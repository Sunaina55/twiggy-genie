import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";

export const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  city: users.city,
  address: users.address,
  lat: users.lat,
  lng: users.lng,
  diet: users.diet,
  allergens: users.allergens,
  budget: users.budget,
  createdAt: users.createdAt,
};

export type PublicUser = {
  id: string;
  name: string;
  email: string;
  city: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  diet: "veg" | "jain" | "eggetarian" | "nonveg";
  allergens: string[];
  budget: number;
  createdAt: Date;
};

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function findPublicUserById(
  userId: string
): Promise<PublicUser | null> {
  if (!UUID_REGEX.test(userId)) {
    return null;
  }

  const [user] = await db
    .select(publicUserColumns)
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return user ?? null;
}

export function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as { code?: unknown; cause?: { code?: unknown } };
  return record.code === "23505" || record.cause?.code === "23505";
}
