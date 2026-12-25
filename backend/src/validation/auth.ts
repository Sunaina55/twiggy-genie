import { z } from "zod";

export const SUPPORTED_DIETS = ["veg", "jain", "eggetarian", "nonveg"] as const;

const dietSchema = z.enum(SUPPORTED_DIETS);

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Valid email address is required").max(254, "Email is too long"));

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .refine((val) => Buffer.byteLength(val, "utf8") <= 72, {
    message: "Password must be at most 72 bytes",
  });

const nameSchema = z.string().trim().min(1, "Name is required").max(120);
const citySchema = z.string().trim().min(1, "City is required").max(100);
const addressSchema = z.string().trim().min(1).max(300).nullable();
const latSchema = z.number().finite().min(-90).max(90).nullable();
const lngSchema = z.number().finite().min(-180).max(180).nullable();
const budgetSchema = z.number().int().min(1).max(100000);

const allergensSchema = z
  .array(z.string().trim().min(1).max(50))
  .max(30)
  .transform((items) => [...new Set(items.map((item) => item.toLowerCase()))]);

function hasValidCoordinatePair(data: {
  lat?: number | null;
  lng?: number | null;
}): boolean {
  const hasLat = data.lat !== undefined;
  const hasLng = data.lng !== undefined;
  if (!hasLat && !hasLng) return true;
  if (hasLat !== hasLng) return false;
  return (data.lat === null) === (data.lng === null);
}

const coordinatePairMessage = {
  message: "lat and lng must both be provided as numbers or both be null",
  path: ["lat"],
};

export const signupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    city: citySchema,
    address: addressSchema.optional(),
    lat: latSchema.optional(),
    lng: lngSchema.optional(),
    diet: dietSchema.default("veg"),
    allergens: allergensSchema.default([]),
    budget: budgetSchema.default(500),
  })
  .strict()
  .refine(hasValidCoordinatePair, coordinatePairMessage);

export const loginSchema = z
  .object({
    email: emailSchema,
    password: z.string().min(1, "Password is required"),
  })
  .strict();

export const updateProfileSchema = z
  .object({
    name: nameSchema.optional(),
    address: addressSchema.optional(),
    city: citySchema.optional(),
    lat: latSchema.optional(),
    lng: lngSchema.optional(),
    diet: dietSchema.optional(),
    allergens: allergensSchema.optional(),
    budget: budgetSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one profile field must be provided",
  })
  .refine(hasValidCoordinatePair, coordinatePairMessage);

export const evalTokenSchema = z
  .object({
    diet: dietSchema,
    allergens: allergensSchema.default([]),
    city: citySchema,
    budget: budgetSchema.default(500),
  })
  .strict();

export function formatZodError(error: z.ZodError) {
  return error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message,
  }));
}
