import "./config/config.js"; // loads .env before anything reads process.env
import { createAuthMiddleware, createLogger, jwtVerifierFromEnv } from "@nexus/common";

export const SERVICE_NAME = "transaction-service";

export const logger = createLogger({ service: SERVICE_NAME });

/** Verifies access tokens (HS256 today, RS256 once JWT_PUBLIC_KEY is set, plan D7). */
export const auth = createAuthMiddleware(jwtVerifierFromEnv());
