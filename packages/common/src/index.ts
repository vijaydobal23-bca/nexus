import "./types.js";

export { UserRole, type AuthUser } from "./types.js";
export {
  CORRELATION_HEADER,
  correlationHeaders,
  getContext,
  getCorrelationId,
  normalizeCorrelationId,
  runWithContext,
  type RequestContext,
} from "./context.js";
export { createLogger, maskAccountNumber, type Logger, type LoggerOptions } from "./logger.js";
export {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  ValidationError,
  codeForStatus,
} from "./errors.js";
export { loadEnvFiles, envBool, envNumber } from "./config/env.js";

export { createServiceApp, finalizeServiceApp, type ServiceAppOptions } from "./http/app.js";
export { correlationMiddleware } from "./http/correlation.js";
export { envelopeBody, envelopeMiddleware, sendData, type ErrorBody } from "./http/envelope.js";
export { errorHandler, normalizeError, notFoundHandler } from "./http/errorHandler.js";
export { healthRouter, healthState, type HealthCheck } from "./http/health.js";
export { registry as metricsRegistry, initMetrics, metricsHandler, metricsMiddleware } from "./http/metrics.js";
export { requestLogger } from "./http/requestLogger.js";
export { validate, type ValidationSchemas } from "./http/validate.js";

export {
  ACCESS_COOKIE,
  createAuthMiddleware,
  createJwtVerifier,
  extractAccessToken,
  jwtVerifierFromEnv,
  type AuthMiddleware,
  type JwtVerifier,
  type JwtVerifierOptions,
} from "./auth/jwt.js";

export {
  configureDnsResolvers,
  connectMongo,
  disconnectMongo,
  isDuplicateKeyError,
  isTransientTransactionError,
  mongoHealthCheck,
} from "./db/mongo.js";

export { startService, type ShutdownHook, type StartServiceOptions } from "./lifecycle.js";

export { cache, redisHealthCheck, type RateLimitResult } from "./cache/redis.js";
export { CacheKeys, CacheNs, CacheTtl, invalidateAccountChange, invalidateAfterPosting } from "./cache/keys.js";
export {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  afterCursor,
  cursorPage,
  decodeCursor,
  encodeCursor,
  offsetPagination,
  parseLimit,
  parseOffsetPagination,

  type CursorPagination,
  type OffsetPage,
  type OffsetPagination,
} from "./http/pagination.js";
export {
  PASSWORD_RULES,
  applySecurity,
  bodyParsers,
  isStrongPassword,
  requireJsonBody,
  safeQueryParser,
  sanitizeBody,
  sanitizeValue,
} from "./http/security.js";
export { z } from "zod";
