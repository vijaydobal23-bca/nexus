import { z } from "@nexus/common";

// Profile picture: an https URL, or a small inline image. Never javascript:,
// http: or arbitrary data: URLs (they would be rendered to staff).
const picture = z
  .string()
  .trim()
  .max(2048, "Picture URL is too long")
  .refine(
    (value) => /^https:\/\/[^\s"'<>]+$/i.test(value) || /^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(value),
    { message: "Picture must be an https URL or a PNG/JPEG/WebP image" }
  );

export const requestAccountSchema = z.object({
  picture,
  accountType: z.enum(["SAVINGS", "CURRENT", "savings", "current"]).optional(),
  branch: z.string().trim().min(1).max(100).optional(),
  currency: z.string().trim().regex(/^[A-Za-z]{3}$/, "Currency must be a 3-letter code").optional(),
});

/** Mongo id, user id or account number (NXBK + 10 digits). */
export const identifierParam = z.object({
  identifier: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9]+$/, "Invalid account identifier"),
});

export const objectIdParam = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id"),
});

export const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

export const requestListQuery = z.object({
  status: z.string().max(20).optional(),
  page: z.string().regex(/^\d{1,6}$/).optional(),
  limit: z.string().regex(/^\d{1,3}$/).optional(),
});

export const systemAccountSchema = z.object({
  picture: picture.optional(),
});
