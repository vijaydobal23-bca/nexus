import { Response } from "express";
import config from "../config/config.js";

export const REFRESH_COOKIE = "refreshToken";
export const ACCESS_COOKIE = "accessToken";

// Secure cookies are only sent over HTTPS. Set COOKIE_SECURE=true wherever TLS
// terminates in front of the app (it must stay off for plain-HTTP local runs).
const secure = (process.env.COOKIE_SECURE ?? "").toLowerCase() === "true";

const cookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "strict" as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
  path: "/api/auth",
};

const accessCookieOptions = {
  httpOnly: true,
  secure,
  sameSite: "strict" as const,
  maxAge: 15 * 60 * 1000,
  path: "/",
};

export const setRefreshCookie = (res: Response, token: string) =>
  res.cookie(REFRESH_COOKIE, token, cookieOptions);

export const clearRefreshCookie = (res: Response) =>
  res.clearCookie(REFRESH_COOKIE, { path: cookieOptions.path, httpOnly: true, secure, sameSite: "strict" });

export const setAccessCookie = (res: Response, token: string) =>
  res.cookie(ACCESS_COOKIE, token, accessCookieOptions);

export const clearAccessCookie = (res: Response) =>
  res.clearCookie(ACCESS_COOKIE, { path: accessCookieOptions.path, httpOnly: true, secure, sameSite: "strict" });