import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { ValidationError } from "../errors.js";
import { zodIssues } from "./errorHandler.js";

export interface ValidationSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

/**
 * Validates and replaces req.body / req.query / req.params with the parsed
 * (coerced, stripped) values. On failure responds 400 VALIDATION_ERROR with the
 * list of issues as error.details.
 */
export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const issues: ReturnType<typeof zodIssues> = [];

    for (const part of ["params", "query", "body"] as const) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part] ?? {});
      if (!result.success) {
        issues.push(
          ...zodIssues(result.error).map((issue) => ({
            ...issue,
            path: issue.path ? `${part}.${issue.path}` : part,
          }))
        );
        continue;
      }

      // Express 5 exposes req.query through a getter, so it cannot be assigned.
      Object.defineProperty(req, part, {
        value: result.data,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }

    if (issues.length > 0) {
      const first = issues[0];
      const message = first?.message ? `${first.path.replace(/^(body|query|params).?/, "") || "request"}: ${first.message}` : "Request validation failed";
      return next(new ValidationError(message, issues));
    }
    return next();
  };
}
