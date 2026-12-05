import type { NextFunction, Request, RequestHandler, Response } from "express";
import { UserRole, createAuthMiddleware, jwtVerifierFromEnv } from "@nexus/common";

/**
 * Edge security for every /api request, in this order:
 *   1. blockSuspiciousClients - known attack scanners and requests without a user agent
 *   2. checkOrigin            - CSRF defence for state-changing requests
 *   3. edgeAuth               - valid access token + role for every non-public route
 *
 * The services still authenticate and authorise every request themselves
 * (defence in depth): the gateway just stops bad traffic before it costs
 * anything downstream.
 */

function deny(res: Response, status: number, code: string, message: string) {
  return res.status(status).json({ success: false, message, error: { code, message } });
}

// ---------------------------------------------------------------- 1. clients
const BLOCKED_AGENTS = ["sqlmap", "nikto", "masscan", "nmap", "zgrab", "dirbuster", "gobuster", "wpscan", "acunetix", "nessus", "havij"];

export function blockSuspiciousClients(): RequestHandler {
  return (req, res, next) => {
    if (!req.path.startsWith("/api/")) return next();
    const ua = String(req.headers["user-agent"] ?? "").toLowerCase();
    if (!ua || BLOCKED_AGENTS.some((agent) => ua.includes(agent))) {
      return deny(res, 403, "FORBIDDEN", "Forbidden");
    }
    return next();
  };
}

// ----------------------------------------------------------------- 2. origin
/**
 * Browsers send Origin (or at least Referer) on cross-site POST/PUT/PATCH/DELETE.
 * A state-changing request whose Origin is not this site (or an allowed origin
 * from ALLOWED_ORIGINS) is refused. Together with SameSite=strict cookies this
 * blocks CSRF. Requests without either header (curl, server-to-server) are not
 * browser CSRF and are allowed: they still need a valid token.
 */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim().toLowerCase())
    .filter(Boolean)
);

function originHost(value: string): string | null {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

export function checkOrigin(): RequestHandler {
  return (req, res, next) => {
    if (SAFE_METHODS.has(req.method) || !req.path.startsWith("/api/")) return next();

    const origin = req.headers.origin ?? req.headers.referer;
    if (!origin) return next();

    const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "").toLowerCase();
    const sourceHost = originHost(String(origin));
    const sourceOrigin = (() => {
      try {
        return new URL(String(origin)).origin.toLowerCase();
      } catch {
        return null;
      }
    })();

    if (sourceHost && (sourceHost === host || (sourceOrigin && allowedOrigins.has(sourceOrigin)))) {
      return next();
    }
    return deny(res, 403, "CSRF_REJECTED", "Cross-site request rejected");
  };
}

// ------------------------------------------------------------------- 3. auth
const auth = createAuthMiddleware(jwtVerifierFromEnv());

/** Routes reachable without an access token (they carry their own proof). */
const PUBLIC_ROUTES: Array<{ method: string; path: RegExp }> = [
  { method: "POST", path: /^\/api\/auth\/(login|register|refresh|logout)\/?$/ },
];

const STAFF = [UserRole.MANAGER, UserRole.EMPLOYEE];

/**
 * Coarse role rules at the edge, most specific first. The services enforce the
 * exact rules again (ownership, manager-only actions, ...).
 */
const ROLE_RULES: Array<{ path: RegExp; methods?: string[]; roles: UserRole[] }> = [
  { path: /^\/api\/auth\/admin(\/|$)/, roles: [UserRole.MANAGER] },
  { path: /^\/api\/auth\/create-employee\/?$/, roles: [UserRole.MANAGER] },
  { path: /^\/api\/account\/admin(\/|$)/, roles: STAFF },
  { path: /^\/api\/admin\/employee(\/|$)/, roles: STAFF },
  { path: /^\/api\/admin(\/|$)/, roles: [UserRole.MANAGER] },
  { path: /^\/api\/transaction\/(deposit|system\/initial-funds)\/?$/, methods: ["POST"], roles: STAFF },
  { path: /^\/api\/transaction(\/transfer)?\/?$/, methods: ["POST"], roles: [UserRole.USER] },
  { path: /^\/api\/account(\/request)?\/?$/, methods: ["POST"], roles: [UserRole.USER] },
];

export function edgeAuth(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith("/api/")) return next();
    if (PUBLIC_ROUTES.some((route) => route.method === req.method && route.path.test(req.path))) {
      return next();
    }

    const rule = ROLE_RULES.find(
      (candidate) => candidate.path.test(req.path) && (!candidate.methods || candidate.methods.includes(req.method))
    );
    const guard = rule ? auth.authorize(...rule.roles) : auth.authenticate;
    return guard(req, res, next);
  };
}
