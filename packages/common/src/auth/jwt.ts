import fs from "node:fs";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import jwt, { type Algorithm } from "jsonwebtoken";
import { z } from "zod";
import { ForbiddenError, UnauthorizedError } from "../errors.js";
import { UserRole, type AuthUser } from "../types.js";

export const ACCESS_COOKIE = "accessToken";

export interface JwtVerifierOptions {
  /** PEM public key: enables RS256 (plan D7). Takes precedence over `secret`. */
  publicKey?: string;
  /** Shared HS256 secret: today's scheme, kept until D7 lands. */
  secret?: string;
  issuer?: string;
  audience?: string;
  /** Clock skew tolerance in seconds. */
  clockToleranceSec?: number;
}

const tokenClaimsSchema = z.object({
  id: z.string().min(1),
  role: z.enum([UserRole.USER, UserRole.EMPLOYEE, UserRole.MANAGER]),
  permissions: z.array(z.string()).optional(),
});

export interface JwtVerifier {
  readonly algorithm: Algorithm;
  verify(token: string): AuthUser;
}

export function createJwtVerifier(options: JwtVerifierOptions): JwtVerifier {
  const key = options.publicKey ?? options.secret;
  if (!key) {
    throw new Error("JWT verification is not configured: set JWT_PUBLIC_KEY(_FILE) or ACCESS_TOKEN_SECRET_KEY");
  }
  const algorithm: Algorithm = options.publicKey ? "RS256" : "HS256";
  // A short HMAC secret can be brute-forced offline from any captured token.
  if (algorithm === "HS256" && key.length < 32) {
    throw new Error("ACCESS_TOKEN_SECRET_KEY must be at least 32 characters");
  }

  return {
    algorithm,
    verify(token: string): AuthUser {
      // Pinning the algorithm prevents alg-confusion (e.g. HS256 signed with the public key).
      const decoded = jwt.verify(token, key, {
        algorithms: [algorithm],
        issuer: options.issuer,
        audience: options.audience,
        clockTolerance: options.clockToleranceSec ?? 5,
      });
      const claims = tokenClaimsSchema.parse(decoded);
      return claims.permissions
        ? { id: claims.id, role: claims.role, permissions: claims.permissions }
        : { id: claims.id, role: claims.role };
    },
  };
}

/** Reads verifier settings from the environment. */
export function jwtVerifierFromEnv(env: NodeJS.ProcessEnv = process.env): JwtVerifier {
  let publicKey = env.JWT_PUBLIC_KEY?.replace(/\\n/g, "\n");
  if (!publicKey && env.JWT_PUBLIC_KEY_FILE) {
    publicKey = fs.readFileSync(env.JWT_PUBLIC_KEY_FILE, "utf8");
  }
  return createJwtVerifier({
    publicKey: publicKey || undefined,
    secret: env.ACCESS_TOKEN_SECRET_KEY || undefined,
    issuer: env.JWT_ISSUER || undefined,
    audience: env.JWT_AUDIENCE || undefined,
  });
}

export function extractAccessToken(req: Request): string | undefined {
  const cookieToken = req.cookies?.[ACCESS_COOKIE];
  if (typeof cookieToken === "string" && cookieToken) return cookieToken;

  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    return token || undefined;
  }
  return undefined;
}

export interface AuthMiddleware {
  authenticate: RequestHandler;
  /** Authenticates if needed, then requires one of the roles. */
  authorize: (...roles: UserRole[]) => RequestHandler;
  /**
   * Requires every listed permission. Managers (admins) implicitly hold all
   * permissions; employees need them in their token.
   */
  requirePermission: (...permissions: string[]) => RequestHandler;
  verifier: JwtVerifier;
}

/**
 * Express middleware that verifies the access token (cookie or Bearer header)
 * and sets req.user. Error messages match the previous per-service middleware,
 * so clients see the same responses.
 */
export function createAuthMiddleware(verifier: JwtVerifier): AuthMiddleware {
  const attachUser = (req: Request): void => {
    if (req.user) return;
    const token = extractAccessToken(req);
    if (!token) throw new UnauthorizedError("Access token missing");
    try {
      req.user = verifier.verify(token);
      req.accessToken = token;
    } catch {
      throw new UnauthorizedError("Invalid or expired access token");
    }
  };

  const authenticate: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
    try {
      attachUser(req);
      next();
    } catch (error) {
      next(error);
    }
  };

  const authorize =
    (...roles: UserRole[]): RequestHandler =>
    (req, _res, next) => {
      try {
        attachUser(req);
        if (!roles.includes(req.user!.role)) {
          throw new ForbiddenError("Forbidden: insufficient role");
        }
        next();
      } catch (error) {
        next(error);
      }
    };

  const requirePermission =
    (...permissions: string[]): RequestHandler =>
    (req, _res, next) => {
      try {
        attachUser(req);
        const user = req.user!;
        if (user.role === UserRole.MANAGER) return next();
        const granted = new Set(user.permissions ?? []);
        if (user.role !== UserRole.EMPLOYEE || !permissions.every((p) => granted.has(p))) {
          throw new ForbiddenError("Forbidden: missing permission");
        }
        next();
      } catch (error) {
        next(error);
      }
    };

  return { authenticate, authorize, requirePermission, verifier };
}
