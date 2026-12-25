import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  addToCart,
  clearCart,
  getCart,
  removeCartItem,
  replaceCart,
  updateCartItemQuantity,
} from "../services/commerce.js";
import { formatZodError } from "../validation/auth.js";
import {
  addToCartSchema,
  replaceCartSchema,
  updateCartItemSchema,
} from "../validation/commerce.js";

const router = Router();

router.use(requireAuth);

router.get("/", async (req, res) => {
  const cart = await getCart(req.user!);
  res.status(200).json(cart);
});

router.put("/", async (req, res) => {
  const parsed = replaceCartSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const cart = await replaceCart(req.user!, parsed.data.items);
  res.status(200).json(cart);
});

router.delete("/", async (req, res) => {
  const cart = await clearCart(req.user!);
  res.status(200).json(cart);
});

router.post("/items", async (req, res) => {
  const parsed = addToCartSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const cart = await addToCart(req.user!, parsed.data);
  res.status(200).json(cart);
});

router.patch("/items/:dishId", async (req, res) => {
  const parsed = updateCartItemSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const dishId = String(req.params.dishId).trim();
  const cart = await updateCartItemQuantity(
    req.user!,
    dishId,
    parsed.data.quantity
  );
  res.status(200).json(cart);
});

router.delete("/items/:dishId", async (req, res) => {
  const dishId = String(req.params.dishId).trim();
  const cart = await removeCartItem(req.user!, dishId);
  res.status(200).json(cart);
});

export default router;
