import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { createRateLimiter } from "../middleware/rateLimit.js";
import {
  getChatSessionSnapshot,
  resetChatSession,
} from "../services/chatStore.js";
import {
  runGenieTurn,
  type GenieStreamEvent,
} from "../services/genieAgent.js";
import { formatZodError } from "../validation/auth.js";

const router = Router();

const chatRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 60,
  message: "Too many chat requests, please try again shortly",
});

const chatBodySchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, "Message is required")
      .max(2000, "Message is too long"),
  })
  .strict();

router.use(requireAuth);

router.get("/state", (req, res) => {
  res.status(200).json(getChatSessionSnapshot(req.user!.id));
});

router.delete("/history", (req, res) => {
  resetChatSession(req.user!.id);
  res.status(200).json({ cleared: true });
});

router.post("/", chatRateLimiter, async (req, res) => {
  const parsed = chatBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: "Validation failed",
      code: "VALIDATION_ERROR",
      details: formatZodError(parsed.error),
    });
    return;
  }

  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let clientClosed = false;
  res.on("close", () => {
    clientClosed = true;
  });

  const emit = (event: GenieStreamEvent) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`event: ${event.type}\n`);
    res.write(`data: ${JSON.stringify(event.data)}\n\n`);
  };

  try {
    await runGenieTurn({
      user: req.user!,
      authToken: req.authToken!,
      message: parsed.data.message,
      emit,
    });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

export default router;
