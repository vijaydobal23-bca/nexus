import { Request, Response, NextFunction } from "express";
import { verifyAccessToken } from "../utils/token.utils.js";
import { ACCESS_COOKIE } from "../utils/cookie.util.js";
import { UserRole } from "../types/user.types.js";

function extractAccessToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[ACCESS_COOKIE];
  if (cookieToken) return cookieToken;

  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return undefined;
}

function attachUserFromToken(req: Request, res: Response): boolean {
  const token = extractAccessToken(req);
  if (!token) {
    res.status(401).json({ message: "Access token missing" });
    return false;
  }

  try {
    req.user = verifyAccessToken(token);
    return true;
  } catch {
    res.status(401).json({ message: "Invalid or expired access token" });
    return false;
  }
}

export const authenticate = (req: Request, res: Response, next: NextFunction) => {
  if (!attachUserFromToken(req, res)) return;
  return next();
};

export const authorize = (...allowedRoles: UserRole[]) => {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user && !attachUserFromToken(req, res)) return;

    if (!allowedRoles.includes(req.user!.role)) {
      return res.status(403).json({ message: "Forbidden: insufficient role" });
    }

    return next();
  };
};

export const identifyUser = authorize(UserRole.USER);
export const identifyEmployee = authorize(UserRole.EMPLOYEE);
export const identifyAdmin = authorize(UserRole.MANAGER);
