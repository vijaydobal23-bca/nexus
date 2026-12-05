import type { Request } from "express";
import mongoose from "mongoose";
import { BadRequestError } from "../errors.js";

/**
 * Pagination helpers.
 *
 * - Offset pagination (page/limit) for small admin lists where a total and
 *   page numbers are useful.
 * - Cursor (keyset) pagination for large, append-heavy collections
 *   (transactions, audit logs). Rows are ordered newest first by _id (an
 *   ObjectId starts with its creation time, and is unique, so the order is
 *   total and stable). The cursor is the last row's _id: page N costs the same
 *   as page 1 (an index range scan, never a skip), and rows inserted while a
 *   user pages never shift or duplicate entries.
 */

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

function intParam(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseLimit(req: Request, fallback = DEFAULT_PAGE_SIZE, max = MAX_PAGE_SIZE): number {
  return Math.min(max, Math.max(1, intParam(req.query.limit, fallback)));
}

export interface OffsetPage {
  page: number;
  limit: number;
  skip: number;
}

export function parseOffsetPagination(req: Request, fallback = DEFAULT_PAGE_SIZE, max = MAX_PAGE_SIZE): OffsetPage {
  const page = Math.max(1, intParam(req.query.page, 1));
  const limit = parseLimit(req, fallback, max);
  return { page, limit, skip: (page - 1) * limit };
}

export interface OffsetPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export function offsetPagination({ page, limit }: OffsetPage, total: number): OffsetPagination {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return { page, limit, total, totalPages, hasMore: page < totalPages };
}

export function encodeCursor(row: { _id: unknown }): string {
  return Buffer.from(String(row._id), "utf8").toString("base64url");
}

/** The ObjectId to page after, or null for the first page. Throws 400 on a malformed cursor. */
export function decodeCursor(value: unknown): mongoose.Types.ObjectId | null {
  if (value === undefined || value === null || value === "") return null;
  const id = Buffer.from(String(value), "base64url").toString("utf8");
  if (!/^[a-f0-9]{24}$/i.test(id)) {
    throw new BadRequestError("Invalid pagination cursor");
  }
  return new mongoose.Types.ObjectId(id);
}

/** Condition for rows after the cursor in { _id: -1 } order; merge it into each query branch. */
export function afterCursor(cursor: mongoose.Types.ObjectId | null): Record<string, unknown> {
  return cursor ? { _id: { $lt: cursor } } : {};
}

export interface CursorPagination {
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
}

/**
 * Query with limit + 1 rows, then pass them here: the extra row only signals
 * that another page exists and is dropped.
 */
export function cursorPage<T extends { _id: unknown }>(
  rows: T[],
  limit: number
): { items: T[]; pagination: CursorPagination } {
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  return {
    items,
    pagination: { limit, hasMore, nextCursor: hasMore && last ? encodeCursor(last) : null },
  };
}
