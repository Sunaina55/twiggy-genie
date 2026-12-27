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
import {
  expandQueryTerms,
  scoreDishRelevance,
} from "./foodTaxonomy.js";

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

export function normalizeDishFamily(name: string): string {
  return name
    .replace(/\s*\((?:regular|special|combo|large|small|half|full|mini)\)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function extractDishFamilyAndVariant(name: string): {
  familyName: string;
  variant: string | null;
} {
  const match = name.match(/\s*\((regular|special|combo|large|small|half|full|mini)\)\s*$/i);
  if (match) {
    return {
      familyName: name.slice(0, match.index).replace(/\s+/g, " ").trim(),
      variant: match[1].charAt(0).toUpperCase() + match[1].slice(1).toLowerCase(),
    };
  }
  return {
    familyName: name.replace(/\s+/g, " ").trim(),
    variant: null,
  };
}

export type DishFamilyOption = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  name: string;
  variant: string | null;
  price: number;
  rating: number;
  etaMinutes: number | null;
  prepMinutes: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  dietaryCheck: ReturnType<typeof checkDishSuitability>;
};

export type DishFamilyGroup = {
  familyKey: string;
  familyName: string;
  cuisine: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  totalOptions: number;
  minPrice: number;
  maxPrice: number;
  options: DishFamilyOption[];
};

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

export type BudgetFallbackOption = {
  id: string;
  restaurantId: string;
  restaurantName: string;
  cuisine: string;
  isOpen: boolean;
  name: string;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  priceOverBudget: number;
  requestedBudget: number;
  prepMinutes: number;
  rating: number;
  etaMinutes: number | null;
  travelMinutes: number | null;
  distanceKm: number | null;
  relevanceScore: number;
  matchReason: string | null;
  dietaryCheck: ReturnType<typeof checkDishSuitability>;
};

export type BudgetFallback = {
  triggered: boolean;
  requestedBudget: number;
  preservedCuisine: string | null;
  preservedQuery: string | null;
  cheapestPrice: number;
  priceDifference: number;
  options: BudgetFallbackOption[];
  message: string;
};

export type MismatchDiagnostics = {
  candidateDishesMatchingQuery: number;
  excludedByClosedRestaurant: number;
  excludedByDiet: number;
  excludedByAllergens: Array<{ allergen: string; count: number }>;
  excludedByPrice: { count: number; cheapestEligibleBeforePrice: number | null };
  excludedByEta: { count: number; fastestEligibleBeforeEta: number | null };
  excludedBySpice: number;
  knownEmptyCategory: string | null;
  reasonSummary: string;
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
  const searchTerm = filters.q?.trim() ?? "";
  const cityLower = effectiveCity?.toLowerCase();
  const cuisineLower = filters.cuisine?.toLowerCase();
  const expanded = searchTerm ? expandQueryTerms(searchTerm) : null;
  const knownEmptyCat =
    expanded?.categories.find((c) => c.knownEmpty)?.id ?? null;

  // Restaurants matching city/cuisine/rating/priceBand (keeping closed ones for diagnostics!)
  const cityScopedRestaurants = restaurantRows.filter((r) => {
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
    return true;
  });

  const candidateRestaurants = filters.openOnly
    ? cityScopedRestaurants.filter((r) => r.isOpen)
    : cityScopedRestaurants;

  const emptyBase = {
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
    restaurants: [] as Array<Record<string, unknown>>,
    recommendedDishes: [] as Array<Record<string, unknown>>,
    dishFamilies: [] as DishFamilyGroup[],
    budgetFallback: null as BudgetFallback | null,
  };

  if (knownEmptyCat) {
    return {
      ...emptyBase,
      mismatchDiagnostics: {
        candidateDishesMatchingQuery: 0,
        excludedByClosedRestaurant: 0,
        excludedByDiet: 0,
        excludedByAllergens: [],
        excludedByPrice: { count: 0, cheapestEligibleBeforePrice: null },
        excludedByEta: { count: 0, fastestEligibleBeforeEta: null },
        excludedBySpice: 0,
        knownEmptyCategory: knownEmptyCat,
        reasonSummary: `No ${knownEmptyCat} items exist in the menu dataset.`,
      } satisfies MismatchDiagnostics,
    };
  }

  if (cityScopedRestaurants.length === 0) {
    return {
      ...emptyBase,
      mismatchDiagnostics: {
        candidateDishesMatchingQuery: 0,
        excludedByClosedRestaurant: 0,
        excludedByDiet: 0,
        excludedByAllergens: [],
        excludedByPrice: { count: 0, cheapestEligibleBeforePrice: null },
        excludedByEta: { count: 0, fastestEligibleBeforeEta: null },
        excludedBySpice: 0,
        knownEmptyCategory: null,
        reasonSummary: `No restaurants matched the requested city/cuisine/rating filters${effectiveCity ? ` in ${effectiveCity}` : ""}.`,
      } satisfies MismatchDiagnostics,
    };
  }

  const allScopedIds = cityScopedRestaurants.map((r) => r.id);
  const dishRows = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, allScopedIds));

  const dishesByRestaurant = new Map<string, (typeof dishRows)[number][]>();
  for (const dish of dishRows) {
    const list = dishesByRestaurant.get(dish.restaurantId) ?? [];
    list.push(dish);
    dishesByRestaurant.set(dish.restaurantId, list);
  }

  // Diagnostic counters across all scoped restaurants (including closed)
  let diagCandidates = 0;
  let diagClosed = 0;
  let diagDiet = 0;
  const diagAllergenMap = new Map<string, number>();
  let diagPrice = 0;
  let cheapestBeforePrice: number | null = null;
  let diagEta = 0;
  let fastestBeforeEta: number | null = null;
  let diagSpice = 0;

  for (const r of cityScopedRestaurants) {
    const { travelMinutes } = calculateTravelEstimate(r, location);
    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    for (const d of rDishes) {
      const rel = scoreDishRelevance(d, r, searchTerm);
      if (searchTerm && !rel.matched) continue;
      diagCandidates += 1;

      if (filters.openOnly && !r.isOpen) {
        diagClosed += 1;
        continue;
      }

      const check = checkDishSuitability(d, {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
      });
      if (check.dietViolation) {
        diagDiet += 1;
        continue;
      }
      if (check.matchedAllergens.length > 0) {
        for (const a of check.matchedAllergens) {
          diagAllergenMap.set(a, (diagAllergenMap.get(a) ?? 0) + 1);
        }
        continue;
      }

      const etaMin = travelMinutes === null ? null : d.prepMinutes + travelMinutes;

      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) {
        diagPrice += 1;
        continue;
      }

      if (filters.maxEta !== undefined) {
        if (etaMin === null || etaMin > filters.maxEta) {
          diagEta += 1;
          if (etaMin !== null && (fastestBeforeEta === null || etaMin < fastestBeforeEta)) {
            fastestBeforeEta = etaMin;
          }
          continue;
        }
      }

      if (
        (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) ||
        (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice)
      ) {
        diagSpice += 1;
      }
    }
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
  const rankedDishes: Array<{
    id: string;
    restaurantId: string;
    restaurantName: string;
    cuisine: string;
    isOpen: boolean;
    name: string;
    vegType: string;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    price: number;
    prepMinutes: number;
    rating: number;
    etaMinutes: number | null;
    travelMinutes: number | null;
    distanceKm: number | null;
    relevanceScore: number;
    matchReason: string | null;
    dietaryCheck: ReturnType<typeof checkDishSuitability>;
  }> = [];

  for (const r of candidateRestaurants) {
    const { distanceKm, travelMinutes } = calculateTravelEstimate(r, location);
    const rDishes = dishesByRestaurant.get(r.id) ?? [];

    let bestRelevance = 0;
    const matchingDishes: typeof rDishes = [];

    for (const d of rDishes) {
      const check = checkDishSuitability(d, {
        diet: effectiveDiet,
        allergens: effectiveAllergens,
      });
      if (!check.compatible) continue;
      if (filters.maxPrice !== undefined && d.price > filters.maxPrice) {
        continue;
      }
      if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) {
        continue;
      }
      if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) {
        continue;
      }
      if (filters.maxEta !== undefined) {
        if (travelMinutes === null) continue;
        if (d.prepMinutes + travelMinutes > filters.maxEta) continue;
      }

      const rel = scoreDishRelevance(d, r, searchTerm);
      if (searchTerm && !rel.matched) continue;

      if (rel.score > bestRelevance) bestRelevance = rel.score;
      matchingDishes.push(d);

      const eta = calculateDeliveryEta(r, d.prepMinutes, location);
      rankedDishes.push({
        id: d.id,
        restaurantId: r.id,
        restaurantName: r.name,
        cuisine: r.cuisine,
        isOpen: r.isOpen,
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
        relevanceScore: rel.score,
        matchReason: rel.matchReason,
        dietaryCheck: check,
      });
    }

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
      bestRelevance,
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

  // Sort restaurants: prioritize relevance when query is present, then chosen sort!
  enriched.sort((a, b) => {
    if (searchTerm && b.bestRelevance !== a.bestRelevance) {
      return b.bestRelevance - a.bestRelevance;
    }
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

  // Rank dishes globally: RELEVANCE FIRST, then open status, spice match, requested sort, rating!
  rankedDishes.sort((a, b) => {
    if (searchTerm && b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    if (a.isOpen !== b.isOpen) return a.isOpen ? -1 : 1;
    if (sort === "price" && a.price !== b.price) return a.price - b.price;
    if (sort === "eta") {
      const ae = a.etaMinutes ?? Number.POSITIVE_INFINITY;
      const be = b.etaMinutes ?? Number.POSITIVE_INFINITY;
      if (ae !== be) return ae - be;
    }
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.price - b.price;
  });

  // STAGE B: Deterministic Budget Fallback.
  // If Stage A returned zero exact matches and an explicit maxPrice was set,
  // re-scan the scoped catalog removing ONLY maxPrice while preserving cuisine,
  // dish query, city, availability, diet, allergens, spice, and ETA constraints.
  let budgetFallback: BudgetFallback | null = null;
  if (enriched.length === 0 && filters.maxPrice !== undefined) {
    const requestedBudget = filters.maxPrice;
    const stageBCandidates: BudgetFallbackOption[] = [];

    for (const r of candidateRestaurants) {
      const { travelMinutes } = calculateTravelEstimate(r, location);
      const rDishes = dishesByRestaurant.get(r.id) ?? [];
      for (const d of rDishes) {
        if (d.price <= requestedBudget) continue;

        const check = checkDishSuitability(d, {
          diet: effectiveDiet,
          allergens: effectiveAllergens,
        });
        if (!check.compatible) continue;
        if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) {
          continue;
        }
        if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) {
          continue;
        }
        if (filters.maxEta !== undefined) {
          if (travelMinutes === null) continue;
          if (d.prepMinutes + travelMinutes > filters.maxEta) continue;
        }

        const rel = scoreDishRelevance(d, r, searchTerm);
        if (searchTerm && !rel.matched) continue;

        const eta = calculateDeliveryEta(r, d.prepMinutes, location);
        stageBCandidates.push({
          id: d.id,
          restaurantId: r.id,
          restaurantName: r.name,
          cuisine: r.cuisine,
          isOpen: r.isOpen,
          name: d.name,
          vegType: d.vegType,
          jainFriendly: d.jainFriendly,
          spiceLevel: d.spiceLevel,
          allergens: d.allergens,
          price: d.price,
          priceOverBudget: d.price - requestedBudget,
          requestedBudget,
          prepMinutes: d.prepMinutes,
          rating: d.rating,
          etaMinutes: eta.etaMinutes,
          travelMinutes: eta.travelMinutes,
          distanceKm: eta.distanceKm,
          relevanceScore: rel.score,
          matchReason: rel.matchReason,
          dietaryCheck: check,
        });
      }
    }

    // Sort Stage B strictly by: cheapest eligible price first (closest to budget), then relevance DESC, then rating DESC
    stageBCandidates.sort((a, b) => {
      if (a.price !== b.price) return a.price - b.price;
      if (searchTerm && b.relevanceScore !== a.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }
      return b.rating - a.rating;
    });

    const fallbackKeys = new Set<string>();
    const options: BudgetFallbackOption[] = [];
    const fallbackFamilyCount = new Set(
      stageBCandidates.map((c) => normalizeDishFamily(c.name))
    ).size;
    const allowTwoSameFamily = fallbackFamilyCount === 1;
    const fallbackFamilyPicked = new Map<string, number>();
    for (const opt of stageBCandidates) {
      const family = normalizeDishFamily(opt.name);
      const restKey = `${opt.restaurantId}:${family}`;
      if (fallbackKeys.has(restKey)) continue;
      const pickedForFamily = fallbackFamilyPicked.get(family) ?? 0;
      const maxPerFamily = allowTwoSameFamily ? 2 : 1;
      if (pickedForFamily >= maxPerFamily) continue;
      fallbackKeys.add(restKey);
      fallbackFamilyPicked.set(family, pickedForFamily + 1);
      options.push(opt);
      if (options.length >= (allowTwoSameFamily ? 2 : 4)) break;
    }

    if (options.length > 0) {
      const cheapest = options[0];
      cheapestBeforePrice = cheapest.price;
      const scopeLabel = filters.cuisine
        ? `${filters.cuisine} food`
        : searchTerm
        ? `"${searchTerm}"`
        : "matching food";
      budgetFallback = {
        triggered: true,
        requestedBudget,
        preservedCuisine: filters.cuisine ?? null,
        preservedQuery: searchTerm || null,
        cheapestPrice: cheapest.price,
        priceDifference: cheapest.price - requestedBudget,
        options,
        message: `I couldn't find ${scopeLabel} within ₹${requestedBudget}. The closest suitable option is ${cheapest.name} from ${cheapest.restaurantName} for ₹${cheapest.price}, which is ₹${cheapest.price - requestedBudget} over your budget. Would you like to increase your budget?`,
      };
    }
  }

  const excludedByAllergens = [...diagAllergenMap.entries()]
    .map(([allergen, count]) => ({ allergen, count }))
    .sort((a, b) => b.count - a.count);

  const reasons: string[] = [];
  if (enriched.length === 0) {
    if (budgetFallback) {
      reasons.push(budgetFallback.message);
    } else if (diagCandidates === 0) {
      reasons.push(
        searchTerm
          ? `No dishes matched "${searchTerm}"${effectiveCity ? ` in ${effectiveCity}` : ""}.`
          : filters.cuisine
          ? `No ${filters.cuisine} dishes matched your constraints${effectiveCity ? ` in ${effectiveCity}` : ""}.`
          : `No dishes matched the requested filters${effectiveCity ? ` in ${effectiveCity}` : ""}.`
      );
    } else {
      if (diagClosed > 0) reasons.push(`${diagClosed} excluded because restaurant is closed`);
      if (diagDiet > 0) reasons.push(`${diagDiet} excluded by your ${effectiveDiet} diet`);
      for (const a of excludedByAllergens) {
        reasons.push(`${a.count} excluded due to ${a.allergen} allergen`);
      }
      if (diagPrice > 0) {
        reasons.push(
          `${diagPrice} exceeded your max price ₹${filters.maxPrice}${cheapestBeforePrice !== null ? ` (cheapest matching dish is ₹${cheapestBeforePrice})` : ""}`
        );
      }
      if (diagEta > 0) {
        reasons.push(
          `${diagEta} exceeded your ETA limit of ${filters.maxEta} min${fastestBeforeEta !== null ? ` (fastest is ${fastestBeforeEta} min)` : ""}`
        );
      }
      if (diagSpice > 0) {
        reasons.push(`${diagSpice} did not match your spice preference`);
      }
    }
  }

  const mismatchDiagnostics: MismatchDiagnostics | null =
    enriched.length === 0
      ? {
          candidateDishesMatchingQuery: diagCandidates,
          excludedByClosedRestaurant: diagClosed,
          excludedByDiet: diagDiet,
          excludedByAllergens,
          excludedByPrice: {
            count: diagPrice,
            cheapestEligibleBeforePrice: cheapestBeforePrice,
          },
          excludedByEta: {
            count: diagEta,
            fastestEligibleBeforeEta: fastestBeforeEta,
          },
          excludedBySpice: diagSpice,
          knownEmptyCategory: knownEmptyCat,
          reasonSummary:
            reasons.join("; ") ||
            "No eligible dishes satisfied all requested constraints.",
        }
      : null;

  // Group ALL eligible dishes by normalized dish family (e.g. "Pani Puri Regular/Special/Combo"
  // collapse into ONE compact DishFamilyGroup with all actual restaurant/variant options!).
  const familyBuckets = new Map<string, typeof rankedDishes>();
  for (const d of rankedDishes) {
    const fam = normalizeDishFamily(d.name);
    const list = familyBuckets.get(fam) ?? [];
    list.push(d);
    familyBuckets.set(fam, list);
  }

  const distinctFamilies = familyBuckets.size;
  const maxFamilies = 6;
  const isBroadSearch = !searchTerm && !filters.cuisine;

  const pickedFamilies = new Set<string>();
  const pickedCuisines = new Set<string>();
  const recommendedDishes: Array<(typeof rankedDishes)[number] & { familyOptionCount: number }> = [];
  const dishFamilies: DishFamilyGroup[] = [];

  const pushFamily = (d: (typeof rankedDishes)[number], fam: string) => {
    const bucket = familyBuckets.get(fam) ?? [d];
    const { familyName } = extractDishFamilyAndVariant(d.name);
    const prices = bucket.map((item) => item.price);
    const seenIds = new Set<string>();
    const options: DishFamilyOption[] = [];
    for (const item of bucket) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      const { variant } = extractDishFamilyAndVariant(item.name);
      options.push({
        id: item.id,
        restaurantId: item.restaurantId,
        restaurantName: item.restaurantName,
        cuisine: item.cuisine,
        name: item.name,
        variant,
        price: item.price,
        rating: item.rating,
        etaMinutes: item.etaMinutes,
        prepMinutes: item.prepMinutes,
        vegType: item.vegType,
        jainFriendly: item.jainFriendly,
        spiceLevel: item.spiceLevel,
        allergens: item.allergens,
        dietaryCheck: item.dietaryCheck,
      });
      if (options.length >= 12) break;
    }

    pickedFamilies.add(fam);
    recommendedDishes.push({ ...d, familyOptionCount: bucket.length });
    dishFamilies.push({
      familyKey: fam,
      familyName,
      cuisine: d.cuisine,
      vegType: d.vegType,
      jainFriendly: d.jainFriendly,
      spiceLevel: d.spiceLevel,
      totalOptions: bucket.length,
      minPrice: Math.min(...prices),
      maxPrice: Math.max(...prices),
      options,
    });
  };

  // Pass 1: For broad requests ("something suitable under 300"), pick the best dish
  // from each DISTINCT cuisine + distinct dish family first for genuine variety.
  if (isBroadSearch && distinctFamilies > 1) {
    for (const d of rankedDishes) {
      const fam = normalizeDishFamily(d.name);
      if (pickedFamilies.has(fam) || pickedCuisines.has(d.cuisine)) continue;
      pickedCuisines.add(d.cuisine);
      pushFamily(d, fam);
      if (dishFamilies.length >= maxFamilies) break;
    }
  }

  // Pass 2: Fill remaining slots with distinct dish families (never duplicating a family!).
  if (dishFamilies.length < maxFamilies) {
    for (const d of rankedDishes) {
      const fam = normalizeDishFamily(d.name);
      if (pickedFamilies.has(fam)) continue;
      pushFamily(d, fam);
      if (dishFamilies.length >= maxFamilies) break;
    }
  }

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
    recommendedDishes,
    dishFamilies,
    budgetFallback,
    mismatchDiagnostics,
    restaurants: enriched.slice(offset, offset + limit).map(({ bestRelevance: _rel, ...rest }) => rest),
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

  const allAnnotated = dishRows.map((d) => {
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
  });

  const matchesNonDietaryFilters = (d: (typeof allAnnotated)[number]) => {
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
  };

  // Personalized eligible recommendations are ALWAYS strictly filtered server-side
  // and separated from full manual menu browsing data.
  const eligibleDishes = allAnnotated
    .filter((d) => d.dietaryCheck.compatible && matchesNonDietaryFilters(d))
    .sort((a, b) => b.rating - a.rating || a.price - b.price);

  const recommendedDishes = eligibleDishes.slice(0, 6);
  const incompatibleCount = allAnnotated.filter(
    (d) => !d.dietaryCheck.compatible
  ).length;

  const mappedDishes = allAnnotated.filter((d) => {
    if (filters.suitableOnly && !d.dietaryCheck.compatible) return false;
    return matchesNonDietaryFilters(d);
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
    appliedFilters: {
      diet: effectiveDiet ?? null,
      excludedAllergens: effectiveAllergens,
      maxPrice: filters.maxPrice ?? null,
      minSpice: filters.minSpice ?? null,
      maxSpice: filters.maxSpice ?? null,
      maxEta: filters.maxEta ?? null,
      suitableOnly: Boolean(filters.suitableOnly),
    },
    eligibleCount: eligibleDishes.length,
    incompatibleCount,
    recommendedDishes,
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
