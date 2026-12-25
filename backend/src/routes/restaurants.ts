import { Router } from "express";
import { optionalAuth } from "../middleware/auth.js";
import {
  getRestaurantMenu,
  searchRestaurants,
} from "../services/commerce.js";
import { formatZodError } from "../validation/auth.js";
import {
  menuQuerySchema,
  restaurantSearchQuerySchema,
} from "../validation/commerce.js";

const router = Router();

router.use(optionalAuth);

router.get("/", async (req, res) => {
  const parsed = restaurantSearchQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const result = await searchRestaurants(parsed.data, req.user);
  res.status(200).json(result);
});

router.get("/:restaurantId/menu", async (req, res) => {
  const parsed = menuQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const restaurantId = String(req.params.restaurantId).trim();
  const result = await getRestaurantMenu(restaurantId, parsed.data, req.user);
  res.status(200).json(result);
});

export default router;
