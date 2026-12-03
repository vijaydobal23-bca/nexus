import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import config from "../config/config.js";
import { TokenPayload } from "../types/user.types.js";

export const signAccessToken = (payload: TokenPayload): string =>
  jwt.sign(payload, config.ACCESS_TOKEN_SECRET_KEY, { expiresIn: "15m" });

export const signRefreshToken = (payload: TokenPayload): string =>
  jwt.sign(payload, config.REFRESH_TOKEN_SECRET_KEY, { expiresIn: "7d" });

export const verifyAccessToken = (token: string): TokenPayload =>
  jwt.verify(token, config.ACCESS_TOKEN_SECRET_KEY) as TokenPayload;

export const verifyRefreshToken = (token: string): TokenPayload =>
  jwt.verify(token, config.REFRESH_TOKEN_SECRET_KEY) as TokenPayload;

export const hashToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");
