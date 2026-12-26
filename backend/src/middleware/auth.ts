import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "../services/auth.js";
import { findPublicUserById, type PublicUser } from "../services/users.js";

declare global {
  namespace Express {
    interface Request {
      user?: PublicUser;
      authToken?: string;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;

  if (!header) {
    res.status(401).json({ error: "Authorization header is required" });
    return;
  }

  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) {
    res.status(401).json({ error: "Authorization header must be a Bearer token" });
    return;
  }

  let userId: string;
  try {
    userId = verifyToken(parts[1]);
  } catch {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  const user = await findPublicUserById(userId);
  if (!user) {
    res.status(401).json({ error: "Invalid or expired token" });
    return;
  }

  req.user = user;
  req.authToken = parts[1];
  next();
}

export async function optionalAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header) {
    next();
    return;
  }

  return requireAuth(req, res, next);
}
