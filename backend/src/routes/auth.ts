import { Router } from "express";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import {
  generateToken,
  hashPassword,
  verifyPassword,
} from "../services/auth.js";
import { isUniqueViolation, publicUserColumns } from "../services/users.js";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import {
  formatZodError,
  loginSchema,
  signupSchema,
} from "../validation/auth.js";

const router = Router();

const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: "Too many authentication attempts, please try again later",
});

router.post("/signup", authRateLimiter, async (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const {
    name,
    email,
    password,
    city,
    address,
    lat,
    lng,
    diet,
    allergens,
    budget,
  } = parsed.data;

  const passwordHash = await hashPassword(password);

  try {
    const [created] = await db
      .insert(users)
      .values({
        name,
        email,
        passwordHash,
        city,
        address: address ?? null,
        lat: lat ?? null,
        lng: lng ?? null,
        diet,
        allergens,
        budget,
      })
      .returning(publicUserColumns);

    const token = generateToken(created.id);
    res.status(201).json({ token, user: created });
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    throw error;
  }
});

router.post("/login", authRateLimiter, async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const { email, password } = parsed.data;

  const [record] = await db
    .select({
      ...publicUserColumns,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (!record || !record.passwordHash) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const valid = await verifyPassword(password, record.passwordHash);
  if (!valid) {
    res.status(401).json({ error: "Invalid email or password" });
    return;
  }

  const { passwordHash: _passwordHash, ...user } = record;
  const token = generateToken(user.id);
  res.status(200).json({ token, user });
});

router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({ user: req.user });
});

export default router;
