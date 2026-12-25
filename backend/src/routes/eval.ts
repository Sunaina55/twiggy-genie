import { randomUUID } from "node:crypto";
import { Router } from "express";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { generateToken } from "../services/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import { evalTokenSchema, formatZodError } from "../validation/auth.js";

const router = Router();

const evalRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 120,
  message: "Too many evaluation token requests, please try again later",
});

router.post("/token", evalRateLimiter, async (req, res) => {
  const parsed = evalTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const { diet, allergens, city, budget } = parsed.data;
  const email = `eval-${randomUUID()}@twiggy.eval.local`;

  const [evalUser] = await db
    .insert(users)
    .values({
      name: "Eval User",
      email,
      passwordHash: null,
      city,
      address: null,
      lat: null,
      lng: null,
      diet,
      allergens,
      budget,
    })
    .returning({ id: users.id });

  const token = generateToken(evalUser.id);
  res.status(201).json({ token });
});

export default router;
