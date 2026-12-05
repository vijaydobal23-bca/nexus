import crypto from "node:crypto";
import bcrypt from "bcrypt";
import { CacheNs, cache } from "@nexus/common";
import { Request, Response } from "express";
import userModel from "../model/user.model.js";
import { UserStatus } from "../types/user.types.js";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  hashToken,
} from "../utils/token.utils.js";
import {
  REFRESH_COOKIE,
  setRefreshCookie,
  clearRefreshCookie,
  setAccessCookie,
  clearAccessCookie,
} from "../utils/cookie.util.js";

function handleAccountError(error: any, res: Response) {
  if (error.code === 11000) {
    return res.status(409).json({ message: "Email already exists" });
  }
  if (error.name === "ValidationError") {
    return res.status(400).json({ message: error.message });
  }
  return res.status(500).json({ message: "Internal server error" });
}

export const register = async (req: Request, res: Response) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required" });
    }

    const exists = await userModel.exists({ email: String(email).toLowerCase() });
    if (exists) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const user = await userModel.create({ name, email, password });
    await cache.bump(CacheNs.users);

    return res.status(201).json({
      message: "User registered successfully",
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error: any) {
    return handleAccountError(error, res);
  }
};

const MAX_LOGIN_FAILURES = Number(process.env.LOGIN_MAX_FAILURES) || 5;
const LOGIN_LOCK_SECONDS = Number(process.env.LOGIN_LOCK_SECONDS) || 15 * 60;
// A real bcrypt hash of a random string: comparing against it when the email
// is unknown makes both failure paths take the same time (no user enumeration).
const DUMMY_HASH = bcrypt.hashSync(crypto.randomUUID(), 10);
const failureKey = (email: string) =>
  `login-fail:${crypto.createHash("sha256").update(email).digest("hex")}`;

export const login = async (req: Request, res: Response) => {
  try {
    // Validated and normalised by loginSchema.
    const { email, password } = req.body as { email: string; password: string };

    // Per-account lockout: stops credential stuffing that rotates IPs (the
    // gateway's per-IP limit cannot see that). Fails open without Redis.
    if ((await cache.count(failureKey(email))) >= MAX_LOGIN_FAILURES) {
      res.setHeader("Retry-After", String(LOGIN_LOCK_SECONDS));
      return res.status(429).json({
        message: "Too many failed login attempts. Try again in 15 minutes.",
      });
    }

    const user = await userModel.findOne({ email }).select("+password");
    const passwordOk = user
      ? await user.comparePassword(password)
      : (await bcrypt.compare(password, DUMMY_HASH), false);

    if (!user || !passwordOk) {
      await cache.increment(failureKey(email), LOGIN_LOCK_SECONDS);
      return res.status(401).json({ message: "Invalid email or password" });
    }

    if (user.status === UserStatus.DISABLED) {
      return res.status(403).json({ message: "This account has been disabled" });
    }

    await cache.del(failureKey(email));

    const payload = { id: user._id.toString(), role: user.role };
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken(payload);

    await userModel.updateOne({ _id: user._id }, { refreshToken: hashToken(refreshToken) });

    // Tokens travel only in httpOnly cookies: never readable by page scripts.
    setRefreshCookie(res, refreshToken);
    setAccessCookie(res, accessToken);
    return res.status(200).json({
      message: "Login successful",
      user: { id: payload.id, name: user.name, email: user.email, role: user.role },
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const refresh = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (!token) {
      return res.status(401).json({ message: "Refresh token missing" });
    }

    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      return res.status(401).json({ message: "Invalid or expired refresh token" });
    }

    const user = await userModel.findById(decoded.id).select("+refreshToken");

    if (
      !user ||
      user.status === UserStatus.DISABLED ||
      !user.refreshToken ||
      user.refreshToken !== hashToken(token)
    ) {
      // reuse of an old token: revoke the session
      if (user) await userModel.updateOne({ _id: user._id }, { $unset: { refreshToken: 1 } });
      clearRefreshCookie(res);
      clearAccessCookie(res);
      return res.status(401).json({ message: "Refresh token revoked" });
    }

    const payload = { id: user._id.toString(), role: user.role };
    const newAccessToken = signAccessToken(payload);
    const newRefreshToken = signRefreshToken(payload);

    await userModel.updateOne({ _id: user._id }, { refreshToken: hashToken(newRefreshToken) });

    setRefreshCookie(res, newRefreshToken);
    setAccessCookie(res, newAccessToken);
    return res.status(200).json({ message: "Token refreshed" });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const logout = async (req: Request, res: Response) => {
  try {
    const token = req.cookies?.[REFRESH_COOKIE];
    if (token) {
      await userModel.updateOne(
        { refreshToken: hashToken(token) },
        { $unset: { refreshToken: 1 } }
      );
    }
    clearRefreshCookie(res);
    clearAccessCookie(res);
    return res.status(200).json({ message: "Logged out" });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const me = async (req: Request, res: Response) => {
  const user = await userModel.findById(req.user!.id).select("-__v").lean();
  if (!user) return res.status(404).json({ message: "User not found" });
  return res.status(200).json({ user });
};
