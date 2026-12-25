import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { publicUserColumns } from "../services/users.js";
import { requireAuth } from "../middleware/auth.js";
import { formatZodError, updateProfileSchema } from "../validation/auth.js";

const router = Router();

router.use(requireAuth);

router.get("/", (req, res) => {
  res.status(200).json({ user: req.user });
});

router.patch("/", async (req, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const updates: Partial<typeof users.$inferInsert> = {};
  const data = parsed.data;

  if (data.name !== undefined) updates.name = data.name;
  if (data.address !== undefined) updates.address = data.address;
  if (data.city !== undefined) updates.city = data.city;
  if (data.lat !== undefined) updates.lat = data.lat;
  if (data.lng !== undefined) updates.lng = data.lng;
  if (data.diet !== undefined) updates.diet = data.diet;
  if (data.allergens !== undefined) updates.allergens = data.allergens;
  if (data.budget !== undefined) updates.budget = data.budget;

  const [updated] = await db
    .update(users)
    .set(updates)
    .where(eq(users.id, req.user!.id))
    .returning(publicUserColumns);

  if (!updated) {
    res.status(404).json({ error: "User not found" });
    return;
  }

  res.status(200).json({ user: updated });
});

export default router;
