import { z } from "zod";
import { SUPPORTED_DIETS } from "../validation/auth.js";

export const dietSchema = z.enum(SUPPORTED_DIETS);

export const locationSourceSchema = z.enum([
  "user_coordinates",
  "default_city_center",
  "unavailable",
]);

export const deliveryLocationSchema = z.object({
  source: locationSourceSchema,
  isEstimated: z.boolean(),
  note: z.string().nullable(),
});

export const deliveryEstimateSchema = z.object({
  prepMinutes: z.number().int(),
  travelMinutes: z.number().int().nullable(),
  etaMinutes: z.number().int().nullable(),
  distanceKm: z.number().nullable(),
  assumedSpeedKmh: z.number(),
  locationSource: locationSourceSchema,
  isEstimatedLocation: z.boolean(),
  locationNote: z.string().nullable(),
  deliveryLat: z.number().nullable(),
  deliveryLng: z.number().nullable(),
});

export const dietaryCheckSchema = z.object({
  compatible: z.boolean(),
  dietViolation: z.boolean(),
  matchedAllergens: z.array(z.string()),
  reasons: z.array(z.string()),
});

export const restaurantSummaryItemSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  openHours: z.string(),
  isOpen: z.boolean(),
  priceBand: z.number().int(),
  lat: z.number(),
  lng: z.number(),
  matchingDishCount: z.number().int(),
  minDishPrice: z.number().nullable(),
  maxDishPrice: z.number().nullable(),
  delivery: z.object({
    minPrepMinutes: z.number().int(),
    travelMinutes: z.number().int().nullable(),
    etaMinutes: z.number().int().nullable(),
    distanceKm: z.number().nullable(),
    assumedSpeedKmh: z.number(),
    locationSource: locationSourceSchema,
    isEstimatedLocation: z.boolean(),
    locationNote: z.string().nullable(),
  }),
});

export const searchRestaurantsInputSchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  minRating: z.number().finite().min(0).max(5).optional(),
  priceBand: z.number().int().min(1).max(4).optional(),
  maxPriceBand: z.number().int().min(1).max(4).optional(),
  maxPrice: z.number().int().min(1).max(100000).optional(),
  diet: dietSchema.optional(),
  excludeAllergens: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  minSpice: z.number().int().min(0).max(5).optional(),
  maxSpice: z.number().int().min(0).max(5).optional(),
  maxEta: z.number().int().min(1).max(300).optional(),
  openOnly: z.boolean().optional(),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(["rating", "eta", "price"]).optional(),
  limit: z.number().int().min(1).max(120).optional(),
  offset: z.number().int().min(0).optional(),
});

export const rankedDishRecommendationSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  cuisine: z.string(),
  isOpen: z.boolean(),
  name: z.string(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  allergens: z.array(z.string()),
  price: z.number().int(),
  prepMinutes: z.number().int(),
  rating: z.number(),
  etaMinutes: z.number().int().nullable(),
  travelMinutes: z.number().int().nullable(),
  distanceKm: z.number().nullable(),
  relevanceScore: z.number(),
  matchReason: z.string().nullable(),
  familyOptionCount: z.number().int().optional(),
  dietaryCheck: dietaryCheckSchema,
});

export const mismatchDiagnosticsSchema = z.object({
  candidateDishesMatchingQuery: z.number().int(),
  excludedByClosedRestaurant: z.number().int(),
  excludedByDiet: z.number().int(),
  excludedByAllergens: z.array(
    z.object({
      allergen: z.string(),
      count: z.number().int(),
    })
  ),
  excludedByPrice: z.object({
    count: z.number().int(),
    cheapestEligibleBeforePrice: z.number().nullable(),
  }),
  excludedByEta: z.object({
    count: z.number().int(),
    fastestEligibleBeforeEta: z.number().nullable(),
  }),
  excludedBySpice: z.number().int(),
  knownEmptyCategory: z.string().nullable(),
  reasonSummary: z.string(),
});

export const budgetFallbackOptionSchema =
  rankedDishRecommendationSchema.extend({
    priceOverBudget: z.number().int(),
    requestedBudget: z.number().int(),
  });

export const budgetFallbackSchema = z.object({
  triggered: z.boolean(),
  requestedBudget: z.number().int(),
  preservedCuisine: z.string().nullable(),
  preservedQuery: z.string().nullable(),
  cheapestPrice: z.number().int(),
  priceDifference: z.number().int(),
  options: z.array(budgetFallbackOptionSchema),
  message: z.string(),
});

export const dishFamilyOptionSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  cuisine: z.string(),
  name: z.string(),
  variant: z.string().nullable(),
  price: z.number().int(),
  rating: z.number(),
  etaMinutes: z.number().int().nullable(),
  prepMinutes: z.number().int(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  allergens: z.array(z.string()),
  dietaryCheck: dietaryCheckSchema,
});

export const dishFamilyGroupSchema = z.object({
  familyKey: z.string(),
  familyName: z.string(),
  cuisine: z.string(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  totalOptions: z.number().int(),
  minPrice: z.number().int(),
  maxPrice: z.number().int(),
  options: z.array(dishFamilyOptionSchema),
});

export const searchRestaurantsOutputSchema = z.object({
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
  appliedFilters: z.object({
    city: z.string().nullable(),
    diet: dietSchema.nullable(),
    excludedAllergens: z.array(z.string()),
    maxPrice: z.number().nullable(),
    minSpice: z.number().nullable(),
    maxSpice: z.number().nullable(),
    maxEta: z.number().nullable(),
    openOnly: z.boolean(),
  }),
  deliveryLocation: deliveryLocationSchema,
  recommendedDishes: z.array(rankedDishRecommendationSchema).optional(),
  dishFamilies: z.array(dishFamilyGroupSchema).optional(),
  budgetFallback: budgetFallbackSchema.nullable().optional(),
  mismatchDiagnostics: mismatchDiagnosticsSchema.nullable().optional(),
  restaurants: z.array(restaurantSummaryItemSchema),
});

export const getMenuInputSchema = z.object({
  restaurantId: z.string().trim().min(1).max(50),
  diet: dietSchema.optional(),
  excludeAllergens: z.array(z.string().trim().min(1).max(50)).max(30).optional(),
  maxPrice: z.number().int().min(1).max(100000).optional(),
  minSpice: z.number().int().min(0).max(5).optional(),
  maxSpice: z.number().int().min(0).max(5).optional(),
  maxEta: z.number().int().min(1).max(300).optional(),
  q: z.string().trim().min(1).max(120).optional(),
  suitableOnly: z.boolean().optional(),
});

export const dishSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int(),
  allergens: z.array(z.string()),
  price: z.number().int(),
  prepMinutes: z.number().int(),
  rating: z.number(),
  etaMinutes: z.number().int().nullable(),
  travelMinutes: z.number().int().nullable(),
  distanceKm: z.number().nullable(),
  dietaryCheck: dietaryCheckSchema,
});

export const getMenuOutputSchema = z.object({
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    rating: z.number(),
    openHours: z.string(),
    isOpen: z.boolean(),
    priceBand: z.number().int(),
    lat: z.number(),
    lng: z.number(),
    summary: z.string(),
  }),
  delivery: z.object({
    travelMinutes: z.number().int().nullable(),
    distanceKm: z.number().nullable(),
    assumedSpeedKmh: z.number(),
    locationSource: locationSourceSchema,
    isEstimatedLocation: z.boolean(),
    locationNote: z.string().nullable(),
  }),
  appliedFilters: z.object({
    diet: dietSchema.nullable(),
    excludedAllergens: z.array(z.string()),
    maxPrice: z.number().nullable(),
    minSpice: z.number().nullable(),
    maxSpice: z.number().nullable(),
    maxEta: z.number().nullable(),
    suitableOnly: z.boolean(),
  }),
  eligibleCount: z.number().int(),
  incompatibleCount: z.number().int(),
  recommendedDishes: z.array(dishSchema),
  dishCount: z.number().int(),
  dishes: z.array(dishSchema),
});

export const addToCartInputSchema = z.object({
  action: z
    .enum(["add", "set", "remove", "replace"])
    .optional()
    .describe(
      "add (default): increment dish qty; set: update dish qty; remove: remove dish; replace: replace whole cart with items[]"
    ),
  dishId: z.string().trim().min(1).max(50).optional(),
  quantity: z.number().int().min(1).max(50).optional(),
  replaceCart: z
    .boolean()
    .optional()
    .describe("When action='add', set true to switch restaurants and replace existing cart"),
  items: z
    .array(
      z.object({
        dishId: z.string().trim().min(1).max(50),
        quantity: z.number().int().min(1).max(50),
      })
    )
    .max(50)
    .optional()
    .describe("Used when action='replace' to atomically replace all cart items"),
});

export const cartRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  isOpen: z.boolean(),
  openHours: z.string(),
  rating: z.number(),
  priceBand: z.number().int(),
});

export const cartOutputSchema = z.object({
  cartId: z.string().nullable(),
  restaurant: cartRestaurantSchema.nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
      lineTotal: z.number().int(),
      prepMinutes: z.number().int(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      allergens: z.array(z.string()),
      dietaryCheck: dietaryCheckSchema,
    })
  ),
  itemCount: z.number().int(),
  subtotal: z.number().int(),
  deliveryFee: z.number().int(),
  total: z.number().int(),
  userBudget: z.number().int(),
  withinBudget: z.boolean(),
  budgetExceeded: z.boolean(),
  requiresExtraConfirmation: z.boolean(),
  delivery: deliveryEstimateSchema.nullable(),
  safetyChecks: z.object({
    allCompatible: z.boolean(),
    restaurantOpen: z.boolean(),
    issues: z.array(z.string()),
  }),
  updatedAt: z.string().nullable(),
});

export const previewOrderInputSchema = z.object({
  maxTotal: z
    .number()
    .int()
    .min(1)
    .max(100000)
    .optional()
    .describe("Optional strict spending cap in INR; cannot be overridden by confirmOverBudget"),
});

export const previewOrderOutputSchema = z.object({
  confirmationId: z.string(),
  restaurant: cartRestaurantSchema,
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
      lineTotal: z.number().int(),
      prepMinutes: z.number().int(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      allergens: z.array(z.string()),
    })
  ),
  subtotal: z.number().int(),
  deliveryFee: z.number().int(),
  total: z.number().int(),
  userBudget: z.number().int(),
  explicitMaxTotal: z.number().int().nullable(),
  budgetExceeded: z.boolean(),
  requiresConfirmation: z.boolean(),
  requiresExtraConfirmation: z.boolean(),
  confirmed: z.boolean(),
  expiresAt: z.string(),
  deliveryAddress: z.string().nullable(),
  delivery: deliveryEstimateSchema,
  warnings: z.array(z.string()),
});

export const orderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);

export const pipelineStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
]);

export const orderOutputSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      isOpen: z.boolean(),
    })
    .nullable(),
  confirmationId: z.string().nullable(),
  status: orderStatusSchema,
  nextStatus: pipelineStatusSchema.nullable(),
  nextStatusAt: z.string().nullable(),
  stageScheduleSeconds: z.object({
    ACCEPTED: z.number(),
    PREPARING: z.number(),
    OUT_FOR_DELIVERY: z.number(),
    DELIVERED: z.number(),
  }),
  subtotal: z.number().int(),
  deliveryFee: z.number().int(),
  total: z.number().int(),
  delivery: z.object({
    prepMinutes: z.number().int(),
    travelMinutes: z.number().int().nullable(),
    etaMinutes: z.number().int().nullable(),
    distanceKm: z.number().nullable(),
    assumedSpeedKmh: z.number(),
    locationSource: z.string(),
    isEstimatedLocation: z.boolean(),
    deliveryAddress: z.string().nullable(),
    deliveryLat: z.number().nullable(),
    deliveryLng: z.number().nullable(),
  }),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      unitPrice: z.number().int(),
      quantity: z.number().int(),
      lineTotal: z.number().int(),
      prepMinutes: z.number().int(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      allergens: z.array(z.string()),
    })
  ),
  statusHistory: z.array(
    z.object({
      status: orderStatusSchema,
      at: z.string(),
      note: z.string().optional(),
    })
  ),
  cancelledAt: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const placeOrderInputSchema = z.object({
  confirmationId: z.uuid("Valid confirmationId from preview_order is required"),
  confirmed: z
    .boolean()
    .describe("Must be true only after obtaining explicit user approval for the preview"),
  confirmExtra: z
    .boolean()
    .optional()
    .describe("Must be true when order total exceeds INR 2000 after additional user confirmation"),
  confirmOverBudget: z
    .boolean()
    .optional()
    .describe("Must be true when total exceeds profile default budget; never overrides explicit maxTotal"),
  maxTotal: z
    .number()
    .int()
    .min(1)
    .max(100000)
    .optional()
    .describe("Optional strict spending limit in INR"),
});

export const trackOrderInputSchema = z.object({
  orderId: z.string().trim().min(1).max(60).optional(),
  limit: z.number().int().min(1).max(100).optional(),
  offset: z.number().int().min(0).optional(),
});

export const trackOrderOutputSchema = z.object({
  mode: z.enum(["single", "history"]),
  order: orderOutputSchema.nullable(),
  total: z.number().int().optional(),
  limit: z.number().int().optional(),
  offset: z.number().int().optional(),
  orders: z.array(orderOutputSchema).optional(),
});

export const cancelOrderInputSchema = z.object({
  orderId: z.string().trim().min(1).max(60),
  reason: z.string().trim().min(1).max(200).optional(),
});
