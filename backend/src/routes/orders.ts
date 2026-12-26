import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";
import {
  advanceOrderStatus,
  cancelOrder,
  confirmOrderPreview,
  createOrderPreview,
  getOrderById,
  listOrders,
  placeOrder,
} from "../services/commerce.js";
import { formatZodError } from "../validation/auth.js";
import {
  advanceOrderSchema,
  cancelOrderSchema,
  confirmOrderSchema,
  listOrdersQuerySchema,
  placeOrderSchema,
  previewOrderSchema,
} from "../validation/commerce.js";

const router = Router();

router.use(requireAuth);

router.post("/preview", async (req, res) => {
  const parsed = previewOrderSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const preview = await createOrderPreview(req.user!, parsed.data);
  res.status(201).json(preview);
});

router.post("/confirm", async (req, res) => {
  const parsed = confirmOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const result = await confirmOrderPreview(req.user!, parsed.data);
  res.status(200).json(result);
});

router.post("/", async (req, res) => {
  const parsed = placeOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const order = await placeOrder(req.user!, parsed.data);
  res.status(201).json(order);
});

router.get("/", async (req, res) => {
  const parsed = listOrdersQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const result = await listOrders(req.user!, parsed.data);
  res.status(200).json(result);
});

router.get("/:orderId", async (req, res) => {
  const orderId = String(req.params.orderId).trim();
  const order = await getOrderById(req.user!, orderId);
  res.status(200).json(order);
});

router.post("/:orderId/advance", async (req, res) => {
  const parsed = advanceOrderSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const orderId = String(req.params.orderId).trim();
  const order = await advanceOrderStatus(req.user!, orderId, parsed.data);
  res.status(200).json(order);
});

router.post("/:orderId/cancel", async (req, res) => {
  const parsed = cancelOrderSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  const orderId = String(req.params.orderId).trim();
  const order = await cancelOrder(req.user!, orderId, parsed.data.reason);
  res.status(200).json(order);
});

export default router;
