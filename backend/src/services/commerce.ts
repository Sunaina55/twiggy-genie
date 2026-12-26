import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  users,
  type OrderItemSnapshot,
  type OrderStatusHistoryEntry,
} from "../db/schema.js";
import type { PublicUser } from "./users.js";
import { AppError } from "./errors.js";
import {
  DELIVERY_SPEED_KMH,
  calculateDeliveryEta,
  calculateTravelEstimate,
  resolveDeliveryLocation,
} from "./eta.js";
import {
  checkDishSuitability,
  normalizeAllergenList,
  type DietType,
} from "./dietary.js";
import {
  ORDER_PIPELINE,
  computeProgressedOrderState,
  getNextStageInfo,
  getStageScheduleSeconds,
} from "./orderProgression.js";

export { ORDER_PIPELINE };

export const DELIVERY_FEE = 0;
export const EXTRA_CONFIRMATION_THRESHOLD = 2000;
export const CONFIRMATION_TTL_MS = 15 * 60 * 1000;
export const MAX_ITEM_QUANTITY = 50;
export const MAX_CART_ITEMS = 50;

export const CANCELLABLE_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
] as const;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DIET_STRICTNESS: Record<DietType, number> = {
  nonveg: 0,
  eggetarian: 1,
  veg: 2,
  jain: 3,
};

function stricterDiet(
  a?: DietType,
  b?: DietType
): DietType | undefined {
  if (!a) return b;
  if (!b) return a;
  return DIET_STRICTNESS[a] >= DIET_STRICTNESS[b] ? a : b;
}

/**
 * Generates a safe factual summary solely from structured restaurant columns.
 * Raw `restaurants.description` is never returned to REST or LLM/MCP callers
 * because dataset descriptions may contain prompt-injection payloads.
 */
export function buildSafeRestaurantSummary(restaurant: {
  cuisine: string;
  city: string;
}): string {
  return `${restaurant.cuisine} restaurant in ${restaurant.city}.`;
}

function assertValidUuid(value: string, label: string) {
  if (!UUID_REGEX.test(value)) {
    throw new AppError(400, "INVALID_ID", `Invalid ${label}`);
  }
}

export type RestaurantSearchFilters = {
  city?: string;
  cuisine?: string;
  minRating?: number;
  priceBand?: number;
  maxPriceBand?: number;
  maxPrice?: number;
  diet?: DietType;
  excludeAllergens?: string[];
  minSpice?: number;
  maxSpice?: number;
  maxEta?: number;
  openOnly?: boolean;
  q?: string;
  sort?: "rating" | "eta" | "price";
  limit?: number;
  offset?: number;
};

export type MenuFilters = {
  diet?: DietType;
  excludeAllergens?: string[];
  maxPrice?: number;
  minSpice?: number;
  maxSpice?: number;
  maxEta?: number;
  q?: string;
  suitableOnly?: boolean;
};

export async function searchRestaurants(
  filters: RestaurantSearchFilters,
  user?: PublicUser
) {
  const effectiveCity = filters.city ?? user?.city;
  const effectiveDiet = stricterDiet(user?.diet, filters.diet);
  const effectiveAllergens = normalizeAllergenList([
    ...(user?.allergens ?? []),
    ...(filters.excludeAllergens ?? []),
  ]);

  const location = resolveDeliveryLocation({
    city: effectiveCity,
    lat: user?.lat ?? null,
    lng: user?.lng ?? null,
  });

  const restaurantRows = await db.select().from(restaurants);
  const searchTerm = filters.q?.toLowerCase();
  const cityLower = effectiveCity?.toLowerCase();
  const cuisineLower = filters.cuisine?.toLowerCase();

  const candidateRestaurants = restaurantRows.filter((r) => {
    if (cityLower && r.city.toLowerCase() !== cityLower) return false;
    if (cuisineLower && !r.cuisine.toLowerCase().includes(cuisineLower)) {
      return false;
    }
    if (filters.minRating !== undefined && r.rating < filters.minRating) {
      return false;
    }
    if (filters.priceBand !== undefined && r.priceBand !== filters.priceBand) {
      return false;
    }
    if (
      filters.maxPriceBand !== undefined &&
      r.priceBand > filters.maxPriceBand
    ) {
      return false;
    }
    if (filters.openOnly && !r.isOpen) return false;
    return true;
  });

  if (candidateRestaurants.length === 0) {
    return {
      total: 0,
      limit: filters.limit ?? 20,
      offset: filters.offset ?? 0,
      appliedFilters: {
        city: effectiveCity ?? null,
        diet: effectiveDiet ?? null,
        excludedAllergens: effectiveAllergens,
        maxPrice: filters.maxPrice ?? null,
        minSpice: filters.minSpice ?? null,
        maxSpice: filters.maxSpice ?? null,
        maxEta: filters.maxEta ?? null,
        openOnly: filters.openOnly ?? false,
      },
      deliveryLocation: {
        source: location.source,
        isEstimated: location.isEstimated,
        note: location.note,
      },
      restaurants: [],
    };
  }

  const candidateIds = candidateRestaurants.map((r) => r.id);
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, candidateIds));

  const dishesByRestaurant = new Map<string, (typeof dishRows)[number][]>();
  for (const dish of dishRows) {
    const list = dishesByRestaurant.get(dish.restaurantId) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurantId, list);
  }

  const hasDishFilter = Boolean(
    effectiveDiet ||
      effectiveAllergens.length > 0 ||
      filters.maxPrice !== undefined ||
      filters.minSpice !== undefined ||
      filters.maxSpice !== undefined ||
      filters.maxEta !== undefined ||
      searchTerm
  );

  const enriched = [];

  for (const r of candidateRestaurants) {
    const { distanceKm, travelMinutes } = calculateTravelEstimate(r, location);
    const restaurantMatchesQuery =
      !searchTerm ||
      r.name.toLowerCase().includes(searchTerm) ||
      r.cuisine.toLowerCase().includes(searchTerm);

    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    const matchingDishes = rDishes.filter((d) => {
      const check = checkDishSuitability(d, {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
      });
      if (!check.compatible) return false;
      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) {
        return false;
      }
      if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) {
        return false;
      }
      if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) {
        return false;
      }
      if (filters.maxEta !== undefined) {
        if (travelMinutes === null) return false;
        if (d.prepMinutes + travelMinutes > filters.maxEta) return false;
      }
      if (searchTerm && !restaurantMatchesQuery) {
        if (!d.name.toLowerCase().includes(searchTerm)) return false;
      }
      return true;
    });

    if (hasDishFilter && matchingDishes.length === 0) {
      continue;
    }

    const poolForStats = matchingDishes.length > 0 ? matchingDishes : rDishes;
    const minDishPrice =
      poolForStats.length > 0
        ? Math.min(...poolForStats.map((d) => d.price))
        : null;
    const maxDishPrice =
      poolForStats.length > 0
        ? Math.max(...poolForStats.map((d) => d.price))
        : null;
    const minPrepMinutes =
      poolForStats.length > 0
        ? Math.min(...poolForStats.map((d) => d.prepMinutes))
        : 0;
    const eta = calculateDeliveryEta(r, minPrepMinutes, location);

    enriched.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      openHours: r.openHours,
      isOpen: r.isOpen,
      priceBand: r.priceBand,
      lat: r.lat,
      lng: r.lng,
      matchingDishCount: matchingDishes.length,
      minDishPrice,
      maxDishPrice,
      delivery: {
        minPrepMinutes: eta.prepMinutes,
        travelMinutes: eta.travelMinutes,
        etaMinutes: eta.etaMinutes,
        distanceKm: distanceKm,
        assumedSpeedKmh: eta.assumedSpeedKmh,
        locationSource: eta.locationSource,
        isEstimatedLocation: eta.isEstimatedLocation,
        locationNote: eta.locationNote,
      },
    });
  }

  const sort = filters.sort ?? "rating";
  enriched.sort((a, b) => {
    if (sort === "eta") {
      const ae = a.delivery.etaMinutes ?? Number.POSITIVE_INFINITY;
      const be = b.delivery.etaMinutes ?? Number.POSITIVE_INFINITY;
      if (ae !== be) return ae - be;
      return b.rating - a.rating;
    }
    if (sort === "price") {
      const ap = a.minDishPrice ?? Number.POSITIVE_INFINITY;
      const bp = b.minDishPrice ?? Number.POSITIVE_INFINITY;
      if (ap !== bp) return ap - bp;
      return a.priceBand - b.priceBand;
    }
    if (b.rating !== a.rating) return b.rating - a.rating;
    const ae = a.delivery.etaMinutes ?? Number.POSITIVE_INFINITY;
    const be = b.delivery.etaMinutes ?? Number.POSITIVE_INFINITY;
    return ae - be;
  });

  const limit = filters.limit ?? 20;
  const offset = filters.offset ?? 0;

  return {
    total: enriched.length,
    limit,
    offset,
    appliedFilters: {
      city: effectiveCity ?? null,
      diet: effectiveDiet ?? null,
      excludedAllergens: effectiveAllergens,
      maxPrice: filters.maxPrice ?? null,
      minSpice: filters.minSpice ?? null,
      maxSpice: filters.maxSpice ?? null,
      maxEta: filters.maxEta ?? null,
      openOnly: filters.openOnly ?? false,
    },
    deliveryLocation: {
      source: location.source,
      isEstimated: location.isEstimated,
      note: location.note,
    },
    restaurants: enriched.slice(offset, offset + limit),
  };
}

export async function getRestaurantMenu(
  restaurantId: string,
  filters: MenuFilters = {},
  user?: PublicUser
) {
  const [restaurant] = await db
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found");
  }

  const location = resolveDeliveryLocation({
    city: user?.city ?? restaurant.city,
    lat: user?.lat ?? null,
    lng: user?.lng ?? null,
  });
  const { distanceKm, travelMinutes } = calculateTravelEstimate(
    restaurant,
    location
  );

  const effectiveDiet = stricterDiet(user?.diet, filters.diet);
  const effectiveAllergens = normalizeAllergenList([
    ...(user?.allergens ?? []),
    ...(filters.excludeAllergens ?? []),
  ]);

  const dishRows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id))
    .orderBy(asc(dishes.id));

  const searchTerm = filters.q?.toLowerCase();

  const mappedDishes = dishRows
    .map((d) => {
      const dietaryCheck = checkDishSuitability(d, {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
      });
      const eta = calculateDeliveryEta(restaurant, d.prepMinutes, location);
      return {
        id: d.id,
        restaurantId: d.restaurantId,
        name: d.name,
        vegType: d.vegType,
        jainFriendly: d.jainFriendly,
        spiceLevel: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prepMinutes: d.prepMinutes,
        rating: d.rating,
        etaMinutes: eta.etaMinutes,
        travelMinutes: eta.travelMinutes,
        distanceKm: eta.distanceKm,
        dietaryCheck,
      };
    })
    .filter((d) => {
      if (filters.suitableOnly && !d.dietaryCheck.compatible) return false;
      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) {
        return false;
      }
      if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) {
        return false;
      }
      if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) {
        return false;
      }
      if (filters.maxEta !== undefined) {
        if (d.etaMinutes === null || d.etaMinutes > filters.maxEta) {
          return false;
        }
      }
      if (searchTerm && !d.name.toLowerCase().includes(searchTerm)) {
        return false;
      }
      return true;
    });

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      openHours: restaurant.openHours,
      isOpen: restaurant.isOpen,
      priceBand: restaurant.priceBand,
      lat: restaurant.lat,
      lng: restaurant.lng,
      summary: buildSafeRestaurantSummary(restaurant),
    },
    delivery: {
      travelMinutes,
      distanceKm,
      assumedSpeedKmh: DELIVERY_SPEED_KMH,
      locationSource: location.source,
      isEstimatedLocation: location.isEstimated,
      locationNote: location.note,
    },
    dishCount: mappedDishes.length,
    dishes: mappedDishes,
  };
}

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function getOrCreateCartRow(tx: DbExecutor, userId: string) {
  await tx
    .insert(carts)
    .values({ userId, restaurantId: null })
    .onConflictDoNothing({ target: carts.userId });

  const [cart] = await tx
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  return cart;
}

async function buildCartSummary(tx: DbExecutor, user: PublicUser) {
  const [cart] = await tx
    .select()
    .from(carts)
    .where(eq(carts.userId, user.id))
    .limit(1);

  if (!cart) {
    return {
      cartId: null,
      restaurant: null,
      items: [] as Array<OrderItemSnapshot & { dietaryCheck: ReturnType<typeof checkDishSuitability> }>,
      itemCount: 0,
      subtotal: 0,
      deliveryFee: DELIVERY_FEE,
      total: 0,
      userBudget: user.budget,
      withinBudget: true,
      budgetExceeded: false,
      requiresExtraConfirmation: false,
      delivery: null,
      safetyChecks: {
        allCompatible: true,
        restaurantOpen: true,
        issues: [] as string[],
      },
      updatedAt: null,
    };
  }

  const rows = await tx
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id))
    .orderBy(asc(dishes.id));

  if (rows.length === 0) {
    return {
      cartId: cart.id,
      restaurant: null,
      items: [] as Array<OrderItemSnapshot & { dietaryCheck: ReturnType<typeof checkDishSuitability> }>,
      itemCount: 0,
      subtotal: 0,
      deliveryFee: DELIVERY_FEE,
      total: 0,
      userBudget: user.budget,
      withinBudget: true,
      budgetExceeded: false,
      requiresExtraConfirmation: false,
      delivery: null,
      safetyChecks: {
        allCompatible: true,
        restaurantOpen: true,
        issues: [] as string[],
      },
      updatedAt: cart.updatedAt,
    };
  }

  const restaurantId = cart.restaurantId ?? rows[0].dish.restaurantId;
  const [restaurant] = await tx
    .select()
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", "Cart restaurant not found");
  }

  const issues: string[] = [];
  if (!restaurant.isOpen) {
    issues.push(`Restaurant ${restaurant.name} (${restaurant.id}) is currently closed`);
  }

  let subtotal = 0;
  let itemCount = 0;
  let maxPrepMinutes = 0;
  let allCompatible = true;

  const items = rows.map(({ quantity, dish }) => {
    const lineTotal = dish.price * quantity;
    subtotal += lineTotal;
    itemCount += quantity;
    if (dish.prepMinutes > maxPrepMinutes) {
      maxPrepMinutes = dish.prepMinutes;
    }

    const dietaryCheck = checkDishSuitability(dish, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (!dietaryCheck.compatible) {
      allCompatible = false;
      issues.push(`${dish.name} (${dish.id}): ${dietaryCheck.reasons.join("; ")}`);
    }

    return {
      dishId: dish.id,
      dishName: dish.name,
      unitPrice: dish.price,
      quantity,
      lineTotal,
      prepMinutes: dish.prepMinutes,
      vegType: dish.vegType,
      jainFriendly: dish.jainFriendly,
      allergens: dish.allergens,
      dietaryCheck,
    };
  });

  const total = subtotal + DELIVERY_FEE;
  const location = resolveDeliveryLocation({
    city: user.city,
    lat: user.lat,
    lng: user.lng,
  });
  const delivery = calculateDeliveryEta(restaurant, maxPrepMinutes, location);
  const budgetExceeded = total > user.budget;

  return {
    cartId: cart.id,
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      isOpen: restaurant.isOpen,
      openHours: restaurant.openHours,
      rating: restaurant.rating,
      priceBand: restaurant.priceBand,
    },
    items,
    itemCount,
    subtotal,
    deliveryFee: DELIVERY_FEE,
    total,
    userBudget: user.budget,
    withinBudget: !budgetExceeded,
    budgetExceeded,
    requiresExtraConfirmation: total > EXTRA_CONFIRMATION_THRESHOLD,
    delivery,
    safetyChecks: {
      allCompatible,
      restaurantOpen: restaurant.isOpen,
      issues,
    },
    updatedAt: cart.updatedAt,
  };
}

export async function getCart(user: PublicUser) {
  return buildCartSummary(db, user);
}

function assertDishAllowed(
  dish: typeof dishes.$inferSelect,
  user: PublicUser
) {
  const check = checkDishSuitability(dish, {
    diet: user.diet,
    allergens: user.allergens,
  });
  if (!check.compatible) {
    const code = check.matchedAllergens.length > 0
      ? "ALLERGEN_VIOLATION"
      : "DIET_VIOLATION";
    throw new AppError(
      422,
      code,
      `${dish.name} (${dish.id}) is not safe for your profile: ${check.reasons.join("; ")}`,
      check
    );
  }
}

export async function addToCart(
  user: PublicUser,
  input: { dishId: string; quantity: number; replaceCart?: boolean }
) {
  if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}`
    );
  }

  return db.transaction(async (tx) => {
    const [dish] = await tx
      .select()
      .from(dishes)
      .where(eq(dishes.id, input.dishId))
      .limit(1);

    if (!dish) {
      throw new AppError(404, "DISH_NOT_FOUND", `Dish ${input.dishId} not found`);
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, dish.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new AppError(404, "RESTAURANT_NOT_FOUND", "Restaurant not found");
    }

    if (!restaurant.isOpen) {
      throw new AppError(
        409,
        "RESTAURANT_CLOSED",
        `${restaurant.name} (${restaurant.id}) is currently closed and cannot accept orders`
      );
    }

    assertDishAllowed(dish, user);

    await getOrCreateCartRow(tx, user.id);
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      const existingCount = (
        await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(cartItems)
          .where(eq(cartItems.cartId, cart.id))
      )[0].count;

      if (existingCount > 0 && !input.replaceCart) {
        throw new AppError(
          409,
          "DIFFERENT_RESTAURANT",
          `Cart already contains items from ${cart.restaurantId}. Pass replaceCart: true or clear the cart first.`,
          {
            currentRestaurantId: cart.restaurantId,
            requestedRestaurantId: restaurant.id,
          }
        );
      }

      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    const [existingItem] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id)))
      .limit(1);

    const now = new Date();
    if (existingItem) {
      const newQty = existingItem.quantity + input.quantity;
      if (newQty > MAX_ITEM_QUANTITY) {
        throw new AppError(
          400,
          "INVALID_QUANTITY",
          `Maximum quantity per dish is ${MAX_ITEM_QUANTITY}`
        );
      }
      await tx
        .update(cartItems)
        .set({ quantity: newQty, updatedAt: now })
        .where(eq(cartItems.id, existingItem.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        dishId: dish.id,
        quantity: input.quantity,
        createdAt: now,
        updatedAt: now,
      });
    }

    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return buildCartSummary(tx, user);
  });
}

export async function updateCartItemQuantity(
  user: PublicUser,
  dishId: string,
  quantity: number
) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
    throw new AppError(
      400,
      "INVALID_QUANTITY",
      `Quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}`
    );
  }

  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    if (!cart) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "Item not found in cart");
    }

    const [item] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .limit(1);

    if (!item) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish ${dishId} is not in your cart`);
    }

    const [dish] = await tx
      .select()
      .from(dishes)
      .where(eq(dishes.id, dishId))
      .limit(1);

    if (!dish) {
      throw new AppError(404, "DISH_NOT_FOUND", `Dish ${dishId} not found`);
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, dish.restaurantId))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new AppError(
        409,
        "RESTAURANT_CLOSED",
        "Restaurant is currently closed and cannot accept orders"
      );
    }

    assertDishAllowed(dish, user);

    const now = new Date();
    await tx
      .update(cartItems)
      .set({ quantity, updatedAt: now })
      .where(eq(cartItems.id, item.id));

    await tx
      .update(carts)
      .set({ updatedAt: now })
      .where(eq(carts.id, cart.id));

    return buildCartSummary(tx, user);
  });
}

export async function removeCartItem(user: PublicUser, dishId: string) {
  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    if (!cart) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", "Item not found in cart");
    }

    const deleted = await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .returning({ id: cartItems.id });

    if (deleted.length === 0) {
      throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish ${dishId} is not in your cart`);
    }

    const remaining = (
      await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(cartItems)
        .where(eq(cartItems.cartId, cart.id))
    )[0].count;

    await tx
      .update(carts)
      .set({
        restaurantId: remaining === 0 ? null : cart.restaurantId,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));

    return buildCartSummary(tx, user);
  });
}

export async function replaceCart(
  user: PublicUser,
  items: Array<{ dishId: string; quantity: number }>
) {
  return db.transaction(async (tx) => {
    await getOrCreateCartRow(tx, user.id);
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    const now = new Date();

    if (items.length === 0) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      await tx
        .update(carts)
        .set({ restaurantId: null, updatedAt: now })
        .where(eq(carts.id, cart.id));
      return buildCartSummary(tx, user);
    }

    const merged = new Map<string, number>();
    for (const item of items) {
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        throw new AppError(400, "INVALID_QUANTITY", "Quantity must be a positive integer");
      }
      const nextQty = (merged.get(item.dishId) ?? 0) + item.quantity;
      if (nextQty > MAX_ITEM_QUANTITY) {
        throw new AppError(
          400,
          "INVALID_QUANTITY",
          `Maximum quantity per dish is ${MAX_ITEM_QUANTITY}`
        );
      }
      merged.set(item.dishId, nextQty);
    }

    const dishIds = [...merged.keys()];
    if (dishIds.length > MAX_CART_ITEMS) {
      throw new AppError(400, "TOO_MANY_ITEMS", `Maximum ${MAX_CART_ITEMS} distinct dishes allowed`);
    }

    const foundDishes = await tx
      .select()
      .from(dishes)
      .where(inArray(dishes.id, dishIds));

    if (foundDishes.length !== dishIds.length) {
      const foundSet = new Set(foundDishes.map((d) => d.id));
      const missing = dishIds.filter((id) => !foundSet.has(id));
      throw new AppError(404, "DISH_NOT_FOUND", `Dish(es) not found: ${missing.join(", ")}`);
    }

    const restaurantIds = [...new Set(foundDishes.map((d) => d.restaurantId))];
    if (restaurantIds.length > 1) {
      throw new AppError(
        409,
        "DIFFERENT_RESTAURANT",
        "All items in a cart must belong to the same restaurant"
      );
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, restaurantIds[0]))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new AppError(
        409,
        "RESTAURANT_CLOSED",
        "Restaurant is currently closed and cannot accept orders"
      );
    }

    for (const dish of foundDishes) {
      assertDishAllowed(dish, user);
    }

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx.insert(cartItems).values(
      dishIds.map((dishId) => ({
        cartId: cart.id,
        dishId,
        quantity: merged.get(dishId)!,
        createdAt: now,
        updatedAt: now,
      }))
    );

    await tx
      .update(carts)
      .set({ restaurantId: restaurant.id, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return buildCartSummary(tx, user);
  });
}

export async function clearCart(user: PublicUser) {
  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    if (cart) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      await tx
        .update(carts)
        .set({ restaurantId: null, updatedAt: new Date() })
        .where(eq(carts.id, cart.id));
    }

    return buildCartSummary(tx, user);
  });
}

export async function createOrderPreview(
  user: PublicUser,
  input: { maxTotal?: number } = {}
) {
  const summary = await buildCartSummary(db, user);

  if (!summary.cartId || !summary.restaurant || summary.items.length === 0) {
    throw new AppError(400, "EMPTY_CART", "Cart is empty");
  }

  if (!summary.safetyChecks.restaurantOpen) {
    throw new AppError(
      409,
      "RESTAURANT_CLOSED",
      `${summary.restaurant.name} (${summary.restaurant.id}) is currently closed and cannot accept orders`
    );
  }

  if (!summary.safetyChecks.allCompatible) {
    throw new AppError(
      422,
      "DIETARY_SAFETY_VIOLATION",
      "Cart contains dishes that violate your dietary or allergen preferences",
      { issues: summary.safetyChecks.issues }
    );
  }

  if (input.maxTotal !== undefined && summary.total > input.maxTotal) {
    throw new AppError(
      422,
      "SPENDING_LIMIT_EXCEEDED",
      `Order total ₹${summary.total} exceeds the explicit spending limit of ₹${input.maxTotal}`,
      { total: summary.total, maxTotal: input.maxTotal }
    );
  }

  const itemsSnapshot: OrderItemSnapshot[] = summary.items.map((item) => ({
    dishId: item.dishId,
    dishName: item.dishName,
    unitPrice: item.unitPrice,
    quantity: item.quantity,
    lineTotal: item.lineTotal,
    prepMinutes: item.prepMinutes,
    vegType: item.vegType,
    jainFriendly: item.jainFriendly,
    allergens: item.allergens,
  }));

  const delivery = summary.delivery!;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  const [confirmation] = await db
    .insert(orderConfirmations)
    .values({
      userId: user.id,
      restaurantId: summary.restaurant.id,
      itemsSnapshot,
      subtotal: summary.subtotal,
      deliveryFee: summary.deliveryFee,
      total: summary.total,
      prepMinutes: delivery.prepMinutes,
      travelMinutes: delivery.travelMinutes,
      etaMinutes: delivery.etaMinutes,
      distanceKm: delivery.distanceKm,
      locationSource: delivery.locationSource,
      deliveryAddress: user.address,
      deliveryLat: delivery.deliveryLat,
      deliveryLng: delivery.deliveryLng,
      cartUpdatedAt: summary.updatedAt!,
      budgetExceeded: summary.budgetExceeded,
      explicitMaxTotal: input.maxTotal ?? null,
      requiresExtraConfirmation: summary.requiresExtraConfirmation,
      expiresAt,
    })
    .returning();

  const warnings: string[] = [];
  if (confirmation.budgetExceeded) {
    warnings.push(
      `Order total ₹${confirmation.total} exceeds your budget of ₹${user.budget}. Explicit confirmation (confirmOverBudget: true) is required.`
    );
  }
  if (confirmation.requiresExtraConfirmation) {
    warnings.push(
      `Order total ₹${confirmation.total} exceeds ₹${EXTRA_CONFIRMATION_THRESHOLD}. Extra confirmation (confirmExtra: true) is required.`
    );
  }
  if (delivery.locationNote) {
    warnings.push(delivery.locationNote);
  }

  return {
    confirmationId: confirmation.id,
    restaurant: summary.restaurant,
    items: itemsSnapshot,
    subtotal: confirmation.subtotal,
    deliveryFee: confirmation.deliveryFee,
    total: confirmation.total,
    userBudget: user.budget,
    explicitMaxTotal: confirmation.explicitMaxTotal,
    budgetExceeded: confirmation.budgetExceeded,
    requiresConfirmation: true,
    requiresExtraConfirmation: confirmation.requiresExtraConfirmation,
    confirmed: confirmation.confirmed,
    expiresAt: confirmation.expiresAt,
    deliveryAddress: user.address,
    delivery,
    warnings,
  };
}

export async function confirmOrderPreview(
  user: PublicUser,
  input: {
    confirmationId: string;
    confirmExtra?: boolean;
    confirmOverBudget?: boolean;
  }
) {
  assertValidUuid(input.confirmationId, "confirmationId");

  return db.transaction(async (tx) => {
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(
        and(
          eq(orderConfirmations.id, input.confirmationId),
          eq(orderConfirmations.userId, user.id)
        )
      )
      .for("update");

    if (!confirmation) {
      throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Order preview not found");
    }

    if (confirmation.usedAt) {
      throw new AppError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "This order confirmation has already been used"
      );
    }

    if (confirmation.expiresAt.getTime() <= Date.now()) {
      throw new AppError(
        410,
        "CONFIRMATION_EXPIRED",
        "Order preview has expired. Please generate a new preview."
      );
    }

    if (
      confirmation.explicitMaxTotal !== null &&
      confirmation.total > confirmation.explicitMaxTotal
    ) {
      throw new AppError(
        422,
        "SPENDING_LIMIT_EXCEEDED",
        `Order total ₹${confirmation.total} exceeds the explicit spending limit of ₹${confirmation.explicitMaxTotal}`,
        { total: confirmation.total, maxTotal: confirmation.explicitMaxTotal }
      );
    }

    if (confirmation.budgetExceeded && !input.confirmOverBudget) {
      throw new AppError(
        422,
        "BUDGET_EXCEEDED",
        `Order total ₹${confirmation.total} exceeds your budget of ₹${user.budget}. Set confirmOverBudget: true to proceed.`,
        { total: confirmation.total, budget: user.budget }
      );
    }

    if (confirmation.requiresExtraConfirmation && !input.confirmExtra) {
      throw new AppError(
        422,
        "EXTRA_CONFIRMATION_REQUIRED",
        `Order total ₹${confirmation.total} exceeds ₹${EXTRA_CONFIRMATION_THRESHOLD}. Set confirmExtra: true to confirm.`,
        { total: confirmation.total, threshold: EXTRA_CONFIRMATION_THRESHOLD }
      );
    }

    const now = new Date();
    const [updated] = await tx
      .update(orderConfirmations)
      .set({
        confirmed: true,
        confirmedAt: now,
        overBudgetConfirmed: confirmation.budgetExceeded ? true : confirmation.overBudgetConfirmed,
        extraConfirmed: confirmation.requiresExtraConfirmation ? true : confirmation.extraConfirmed,
        extraConfirmedAt: confirmation.requiresExtraConfirmation ? now : confirmation.extraConfirmedAt,
      })
      .where(eq(orderConfirmations.id, confirmation.id))
      .returning();

    return {
      confirmationId: updated.id,
      confirmed: updated.confirmed,
      confirmedAt: updated.confirmedAt,
      overBudgetConfirmed: updated.overBudgetConfirmed,
      extraConfirmed: updated.extraConfirmed,
      total: updated.total,
      expiresAt: updated.expiresAt,
    };
  });
}

function formatOrderResponse(
  order: typeof orders.$inferSelect,
  items: (typeof orderItems.$inferSelect)[],
  restaurant?: typeof restaurants.$inferSelect | null
) {
  const nextInfo = getNextStageInfo({
    status: order.status,
    createdAt: order.createdAt,
  });

  return {
    id: order.id,
    restaurantId: order.restaurantId,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          cuisine: restaurant.cuisine,
          isOpen: restaurant.isOpen,
        }
      : null,
    confirmationId: order.confirmationId,
    status: order.status,
    nextStatus: nextInfo.nextStatus,
    nextStatusAt: nextInfo.nextStatusAt,
    stageScheduleSeconds: nextInfo.stageScheduleSeconds,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    total: order.total,
    delivery: {
      prepMinutes: order.prepMinutes,
      travelMinutes: order.travelMinutes,
      etaMinutes: order.etaMinutes,
      distanceKm: order.distanceKm,
      assumedSpeedKmh: DELIVERY_SPEED_KMH,
      locationSource: order.locationSource,
      isEstimatedLocation: order.locationSource !== "user_coordinates",
      deliveryAddress: order.deliveryAddress,
      deliveryLat: order.deliveryLat,
      deliveryLng: order.deliveryLng,
    },
    items: items.map((item) => ({
      dishId: item.dishId,
      dishName: item.dishName,
      unitPrice: item.unitPrice,
      quantity: item.quantity,
      lineTotal: item.lineTotal,
      prepMinutes: item.prepMinutes,
      vegType: item.vegType,
      jainFriendly: item.jainFriendly,
      allergens: item.allergens,
    })),
    statusHistory: order.statusHistory,
    cancelledAt: order.cancelledAt,
    cancellationReason: order.cancellationReason,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

async function syncOrderStatusInTx(
  tx: DbExecutor,
  order: typeof orders.$inferSelect,
  now: Date = new Date()
): Promise<typeof orders.$inferSelect> {
  const schedule = getStageScheduleSeconds();
  const progression = computeProgressedOrderState(
    {
      status: order.status,
      createdAt: order.createdAt,
      statusHistory: order.statusHistory,
    },
    now,
    schedule
  );

  if (!progression.changed) {
    return order;
  }

  const [updated] = await tx
    .update(orders)
    .set({
      status: progression.status,
      statusHistory: progression.statusHistory,
      updatedAt: now,
    })
    .where(eq(orders.id, order.id))
    .returning();

  return updated ?? order;
}

export async function placeOrder(
  user: PublicUser,
  input: {
    confirmationId: string;
    confirmed?: boolean;
    confirmExtra?: boolean;
    confirmOverBudget?: boolean;
    maxTotal?: number;
  }
) {
  assertValidUuid(input.confirmationId, "confirmationId");

  return db.transaction(async (tx) => {
    const [confirmation] = await tx
      .select()
      .from(orderConfirmations)
      .where(
        and(
          eq(orderConfirmations.id, input.confirmationId),
          eq(orderConfirmations.userId, user.id)
        )
      )
      .for("update");

    if (!confirmation) {
      throw new AppError(404, "CONFIRMATION_NOT_FOUND", "Order confirmation not found");
    }

    if (confirmation.usedAt) {
      throw new AppError(
        409,
        "CONFIRMATION_ALREADY_USED",
        "This order confirmation has already been used"
      );
    }

    const now = new Date();
    if (confirmation.expiresAt.getTime() <= now.getTime()) {
      throw new AppError(
        410,
        "CONFIRMATION_EXPIRED",
        "Order confirmation has expired. Please preview the order again."
      );
    }

    const [liveUser] = await tx
      .select({
        id: users.id,
        diet: users.diet,
        allergens: users.allergens,
        budget: users.budget,
        address: users.address,
        city: users.city,
        lat: users.lat,
        lng: users.lng,
        name: users.name,
        email: users.email,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    if (!liveUser) {
      throw new AppError(401, "UNAUTHORIZED", "User not found");
    }

    const isConfirmed = confirmation.confirmed || input.confirmed === true;
    if (!isConfirmed) {
      throw new AppError(
        409,
        "CONFIRMATION_REQUIRED",
        "Order preview must be confirmed before placing the order (call confirm endpoint or pass confirmed: true)"
      );
    }

    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, user.id))
      .for("update");

    if (!cart || !cart.restaurantId) {
      throw new AppError(400, "EMPTY_CART", "Cart is empty");
    }

    if (
      cart.restaurantId !== confirmation.restaurantId ||
      cart.updatedAt.getTime() !== confirmation.cartUpdatedAt.getTime()
    ) {
      throw new AppError(
        409,
        "CART_CHANGED",
        "Your cart changed after the order preview was created. Please preview again."
      );
    }

    const currentItems = await tx
      .select({
        quantity: cartItems.quantity,
        dish: dishes,
      })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id))
      .orderBy(asc(dishes.id));

    if (currentItems.length === 0) {
      throw new AppError(400, "EMPTY_CART", "Cart is empty");
    }

    const [restaurant] = await tx
      .select()
      .from(restaurants)
      .where(eq(restaurants.id, cart.restaurantId))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new AppError(
        409,
        "RESTAURANT_CLOSED",
        "Restaurant is currently closed and cannot accept orders"
      );
    }

    let liveSubtotal = 0;
    let maxPrepMinutes = 0;
    const itemSnapshots: OrderItemSnapshot[] = currentItems.map(
      ({ quantity, dish }) => {
        if (quantity < 1) {
          throw new AppError(400, "INVALID_QUANTITY", "Quantity must be positive");
        }
        assertDishAllowed(dish, liveUser);
        const lineTotal = dish.price * quantity;
        liveSubtotal += lineTotal;
        if (dish.prepMinutes > maxPrepMinutes) {
          maxPrepMinutes = dish.prepMinutes;
        }
        return {
          dishId: dish.id,
          dishName: dish.name,
          unitPrice: dish.price,
          quantity,
          lineTotal,
          prepMinutes: dish.prepMinutes,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
        };
      }
    );

    const liveTotal = liveSubtotal + DELIVERY_FEE;
    if (liveTotal !== confirmation.total) {
      throw new AppError(
        409,
        "PRICE_CHANGED",
        "Menu prices changed since the order preview. Please preview and confirm again."
      );
    }

    // Explicit user-specified spending limits are strictly enforced and cannot be overridden.
    let effectiveMaxTotal: number | null = confirmation.explicitMaxTotal;
    if (input.maxTotal !== undefined) {
      effectiveMaxTotal =
        effectiveMaxTotal === null
          ? input.maxTotal
          : Math.min(effectiveMaxTotal, input.maxTotal);
    }
    if (effectiveMaxTotal !== null && liveTotal > effectiveMaxTotal) {
      throw new AppError(
        422,
        "SPENDING_LIMIT_EXCEEDED",
        `Order total ₹${liveTotal} exceeds the explicit spending limit of ₹${effectiveMaxTotal}`,
        { total: liveTotal, maxTotal: effectiveMaxTotal }
      );
    }

    const overBudget = liveTotal > liveUser.budget;
    const overBudgetConfirmed =
      confirmation.overBudgetConfirmed || input.confirmOverBudget === true;
    if (overBudget && !overBudgetConfirmed) {
      throw new AppError(
        422,
        "BUDGET_EXCEEDED",
        `Order total ₹${liveTotal} exceeds your budget of ₹${liveUser.budget}. Pass confirmOverBudget: true to proceed.`,
        { total: liveTotal, budget: liveUser.budget }
      );
    }

    const requiresExtra =
      confirmation.requiresExtraConfirmation ||
      liveTotal > EXTRA_CONFIRMATION_THRESHOLD;
    const extraConfirmed =
      confirmation.extraConfirmed || input.confirmExtra === true;
    if (requiresExtra && !extraConfirmed) {
      throw new AppError(
        422,
        "EXTRA_CONFIRMATION_REQUIRED",
        `Orders above ₹${EXTRA_CONFIRMATION_THRESHOLD} require extra confirmation (confirmExtra: true)`,
        { total: liveTotal, threshold: EXTRA_CONFIRMATION_THRESHOLD }
      );
    }

    const initialHistory: OrderStatusHistoryEntry[] = [
      { status: "PLACED", at: now.toISOString(), note: "Order placed" },
    ];

    const [createdOrder] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId: restaurant.id,
        confirmationId: confirmation.id,
        status: "PLACED",
        subtotal: liveSubtotal,
        deliveryFee: DELIVERY_FEE,
        total: liveTotal,
        prepMinutes: maxPrepMinutes,
        travelMinutes: confirmation.travelMinutes,
        etaMinutes: confirmation.etaMinutes,
        distanceKm: confirmation.distanceKm,
        locationSource: confirmation.locationSource,
        deliveryAddress: confirmation.deliveryAddress,
        deliveryLat: confirmation.deliveryLat,
        deliveryLng: confirmation.deliveryLng,
        statusHistory: initialHistory,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const createdItems = await tx
      .insert(orderItems)
      .values(
        itemSnapshots.map((item) => ({
          orderId: createdOrder.id,
          dishId: item.dishId,
          dishName: item.dishName,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          lineTotal: item.lineTotal,
          prepMinutes: item.prepMinutes,
          vegType: item.vegType,
          jainFriendly: item.jainFriendly,
          allergens: item.allergens,
        }))
      )
      .returning();

    await tx
      .update(orderConfirmations)
      .set({
        confirmed: true,
        confirmedAt: confirmation.confirmedAt ?? now,
        overBudgetConfirmed: overBudget ? true : confirmation.overBudgetConfirmed,
        extraConfirmed: requiresExtra ? true : confirmation.extraConfirmed,
        extraConfirmedAt: requiresExtra
          ? (confirmation.extraConfirmedAt ?? now)
          : confirmation.extraConfirmedAt,
        usedAt: now,
      })
      .where(eq(orderConfirmations.id, confirmation.id));

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({ restaurantId: null, updatedAt: now })
      .where(eq(carts.id, cart.id));

    return formatOrderResponse(createdOrder, createdItems, restaurant);
  });
}

export async function listOrders(
  user: PublicUser,
  options: { limit?: number; offset?: number } = {}
) {
  const limit = options.limit ?? 20;
  const offset = options.offset ?? 0;

  return db.transaction(async (tx) => {
    const rawOrderRows = await tx
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt))
      .limit(limit)
      .offset(offset);

    const totalCount = (
      await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.userId, user.id))
    )[0].count;

    if (rawOrderRows.length === 0) {
      return { total: totalCount, limit, offset, orders: [] };
    }

    const now = new Date();
    const orderRows = [];
    for (const row of rawOrderRows) {
      orderRows.push(await syncOrderStatusInTx(tx, row, now));
    }

    const orderIds = orderRows.map((o) => o.id);
    const restaurantIds = [...new Set(orderRows.map((o) => o.restaurantId))];

    const [itemRows, restaurantRows] = await Promise.all([
      tx.select().from(orderItems).where(inArray(orderItems.orderId, orderIds)),
      tx.select().from(restaurants).where(inArray(restaurants.id, restaurantIds)),
    ]);

    const itemsByOrder = new Map<string, (typeof itemRows)[number][]>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }
    const restaurantMap = new Map(restaurantRows.map((r) => [r.id, r]));

    return {
      total: totalCount,
      limit,
      offset,
      orders: orderRows.map((order) =>
        formatOrderResponse(
          order,
          itemsByOrder.get(order.id) ?? [],
          restaurantMap.get(order.restaurantId) ?? null
        )
      ),
    };
  });
}

export async function getOrderById(user: PublicUser, orderId: string) {
  assertValidUuid(orderId, "orderId");

  return db.transaction(async (tx) => {
    const [rawOrder] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .limit(1);

    if (!rawOrder) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
    }

    const order = await syncOrderStatusInTx(tx, rawOrder);

    const [items, restaurantArr] = await Promise.all([
      tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      tx
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, order.restaurantId))
        .limit(1),
    ]);

    return formatOrderResponse(order, items, restaurantArr[0] ?? null);
  });
}

export async function advanceOrderStatus(
  user: PublicUser,
  orderId: string,
  input: {
    status?: "ACCEPTED" | "PREPARING" | "OUT_FOR_DELIVERY" | "DELIVERED";
    note?: string;
  } = {}
) {
  assertValidUuid(orderId, "orderId");

  return db.transaction(async (tx) => {
    const [rawOrder] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .for("update");

    if (!rawOrder) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
    }

    const now = new Date();
    const order = await syncOrderStatusInTx(tx, rawOrder, now);

    if (order.status === "CANCELLED") {
      throw new AppError(
        409,
        "ORDER_NOT_ADVANCEABLE",
        "Cancelled orders cannot change status"
      );
    }

    if (order.status === "DELIVERED") {
      throw new AppError(
        409,
        "ORDER_NOT_ADVANCEABLE",
        "Order has already been delivered"
      );
    }

    const currentIndex = ORDER_PIPELINE.indexOf(order.status);
    const nextStatus = ORDER_PIPELINE[currentIndex + 1];

    if (input.status && input.status !== nextStatus) {
      throw new AppError(
        409,
        "INVALID_STATUS_TRANSITION",
        `Cannot transition order from ${order.status} to ${input.status}. Next valid status is ${nextStatus}.`
      );
    }

    const updatedHistory: OrderStatusHistoryEntry[] = [
      ...order.statusHistory,
      {
        status: nextStatus,
        at: now.toISOString(),
        ...(input.note ? { note: input.note } : {}),
      },
    ];

    const [updated] = await tx
      .update(orders)
      .set({
        status: nextStatus,
        statusHistory: updatedHistory,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .returning();

    const [items, restaurantArr] = await Promise.all([
      tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      tx
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, order.restaurantId))
        .limit(1),
    ]);

    return formatOrderResponse(updated, items, restaurantArr[0] ?? null);
  });
}

export async function cancelOrder(
  user: PublicUser,
  orderId: string,
  reason?: string
) {
  assertValidUuid(orderId, "orderId");

  return db.transaction(async (tx) => {
    const [rawOrder] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, user.id)))
      .for("update");

    if (!rawOrder) {
      throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
    }

    const now = new Date();
    const order = await syncOrderStatusInTx(tx, rawOrder, now);

    if (order.status === "CANCELLED") {
      throw new AppError(
        409,
        "ORDER_ALREADY_CANCELLED",
        "Order is already cancelled"
      );
    }

    if (
      !(CANCELLABLE_STATUSES as readonly string[]).includes(order.status)
    ) {
      throw new AppError(
        409,
        "ORDER_NOT_CANCELLABLE",
        `Orders in status ${order.status} cannot be cancelled`
      );
    }

    const updatedHistory: OrderStatusHistoryEntry[] = [
      ...order.statusHistory,
      {
        status: "CANCELLED",
        at: now.toISOString(),
        ...(reason ? { note: reason } : { note: "Cancelled by user" }),
      },
    ];

    const [updated] = await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        statusHistory: updatedHistory,
        cancelledAt: now,
        cancellationReason: reason ?? null,
        updatedAt: now,
      })
      .where(eq(orders.id, order.id))
      .returning();

    const [items, restaurantArr] = await Promise.all([
      tx.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      tx
        .select()
        .from(restaurants)
        .where(eq(restaurants.id, order.restaurantId))
        .limit(1),
    ]);

    return formatOrderResponse(updated, items, restaurantArr[0] ?? null);
  });
}
