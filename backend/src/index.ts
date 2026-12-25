import "dotenv/config";
import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import authRouter from "./routes/auth.js";
import profileRouter from "./routes/profile.js";
import evalRouter from "./routes/eval.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.use("/api/auth", authRouter);
app.use("/api/profile", profileRouter);
app.use("/api/eval", evalRouter);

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
