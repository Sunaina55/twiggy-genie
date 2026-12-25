import "dotenv/config";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const secret = process.env.JWT_SECRET ?? "";

if (secret.length < 32) {
  throw new Error("JWT_SECRET is missing or too short");
}

export async function hashPassword(password: string) {
  if (bcrypt.truncates(password)) {
    throw new Error("Password is too long");
  }

  return bcrypt.hash(password, 12);
}

export async function verifyPassword(
  password: string,
  hash: string
) {
  if (bcrypt.truncates(password)) {
    return false;
  }

  return bcrypt.compare(password, hash);
}

export function generateToken(userId: string) {
  return jwt.sign({}, secret, {
    subject: userId,
    algorithm: "HS256",
    expiresIn: "7d"
  });
}

export function verifyToken(token: string) {
  const payload = jwt.verify(token, secret, {
    algorithms: ["HS256"]
  });

  if (typeof payload !== "object" || !payload.sub) {
    throw new Error("Invalid token");
  }

  return payload.sub;
}