import "dotenv/config";
import cors from "cors";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import authRouter from "./routes/auth.js";
import profileRouter from "./routes/profile.js";
import evalRouter from "./routes/eval.js";
import restaurantsRouter from "./routes/restaurants.js";
import cartRouter from "./routes/cart.js";
import ordersRouter from "./routes/orders.js";
import mcpRouter from "./routes/mcp.js";
import chatRouter from "./routes/chat.js";
import { AppError } from "./services/errors.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;

const allowedOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.disable("x-powered-by");
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(new AppError(403, "CORS_FORBIDDEN", "Origin is not allowed by CORS"));
    },
    credentials: true,
    allowedHeaders: ["Content-Type", "Authorization"],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  })
);
app.use(express.json({ limit: "64kb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/eval", evalRouter);
app.use("/api/restaurants", restaurantsRouter);
app.use("/api/cart", cartRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/chat", chatRouter);
app.use("/mcp", mcpRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.use(
  (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
  ): void => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.details !== undefined ? { details: err.details } : {}),
      });
      return;
    }

    const bodyParserError = err as { type?: string; status?: number };
    if (bodyParserError?.type === "entity.parse.failed") {
      res.status(400).json({ error: "Invalid JSON payload" });
      return;
    }

    if (bodyParserError?.type === "entity.too.large") {
      res.status(413).json({ error: "Request payload too large" });
      return;
    }

    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Unhandled request error:", message);
    res.status(500).json({ error: "Internal server error" });
  }
);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
