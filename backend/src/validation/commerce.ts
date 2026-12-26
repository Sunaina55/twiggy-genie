import { z } from "zod";
import { SUPPORTED_DIETS } from "./auth.js";

const dietSchema = z.enum(SUPPORTED_DIETS);

const booleanQueryParam = z
  .enum(["true", "false"])
  .transform((val) => val === "true");

const commaListSchema = z
  .string()
  .transform((val) =>
    val
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
  );

const optionalInt = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max).optional();

const optionalNumber = (min: number, max: number) =>
  z.coerce.number().finite().min(min).max(max).optional();

export const restaurantSearchQuerySchema = z.object({
  city: z.string().trim().min(1).max(100).optional(),
  cuisine: z.string().trim().min(1).max(100).optional(),
  minRating: optionalNumber(0, 5),
  priceBand: optionalInt(1, 4),
  maxPriceBand: optionalInt(1, 4),
  maxPrice: optionalInt(1, 100000),
  diet: dietSchema.optional(),
  excludeAllergens: commaListSchema.optional(),
  minSpice: optionalInt(0, 5),
  maxSpice: optionalInt(0, 5),
  maxEta: optionalInt(1, 300),
  openOnly: booleanQueryParam.optional(),
  q: z.string().trim().min(1).max(120).optional(),
  sort: z.enum(["rating", "eta", "price"]).default("rating"),
  limit: z.coerce.number().int().min(1).max(120).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const menuQuerySchema = z.object({
  diet: dietSchema.optional(),
  excludeAllergens: commaListSchema.optional(),
  maxPrice: optionalInt(1, 100000),
  minSpice: optionalInt(0, 5),
  maxSpice: optionalInt(0, 5),
  maxEta: optionalInt(1, 300),
  q: z.string().trim().min(1).max(120).optional(),
  suitableOnly: booleanQueryParam.optional(),
});

export const addToCartSchema = z
  .object({
    dishId: z.string().trim().min(1).max(50),
    quantity: z.number().int().min(1, "Quantity must be at least 1").max(50),
    replaceCart: z.boolean().optional().default(false),
  })
  .strict();

export const updateCartItemSchema = z
  .object({
    quantity: z.number().int().min(1, "Quantity must be at least 1").max(50),
  })
  .strict();

export const replaceCartSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            dishId: z.string().trim().min(1).max(50),
            quantity: z
              .number()
              .int()
              .min(1, "Quantity must be at least 1")
              .max(50),
          })
          .strict()
      )
      .max(50),
  })
  .strict();

export const previewOrderSchema = z
  .object({
    maxTotal: z.number().int().min(1).max(100000).optional(),
  })
  .strict();

export const confirmOrderSchema = z
  .object({
    confirmationId: z.uuid("Valid confirmationId is required"),
    confirmExtra: z.boolean().optional().default(false),
    confirmOverBudget: z.boolean().optional().default(false),
  })
  .strict();

export const placeOrderSchema = z
  .object({
    confirmationId: z.uuid("Valid confirmationId is required"),
    confirmed: z.boolean().optional(),
    confirmExtra: z.boolean().optional(),
    confirmOverBudget: z.boolean().optional(),
    maxTotal: z.number().int().min(1).max(100000).optional(),
  })
  .strict();

export const advanceOrderSchema = z
  .object({
    status: z
      .enum(["ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"])
      .optional(),
    note: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .strict();

export const listOrdersQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
