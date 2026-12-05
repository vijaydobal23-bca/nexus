import { PASSWORD_RULES, isStrongPassword, z } from "@nexus/common";

const email = z.string().trim().toLowerCase().max(254).email("Please provide a valid email");
const strongPassword = z.string().refine(isStrongPassword, { message: PASSWORD_RULES });

export const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email,
  password: strongPassword,
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Email is required").max(254),
  // Length cap only: login must not reveal the password policy of old accounts.
  password: z.string().min(1, "Password is required").max(128),
});

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  email,
  password: strongPassword,
  role: z.enum(["employee", "manager"], { message: "Role must be employee or manager" }),
});

export const objectIdParam = z.object({
  id: z.string().regex(/^[a-f0-9]{24}$/i, "Invalid id"),
});

export const listQuery = z
  .object({
    page: z.string().regex(/^\d{1,6}$/).optional(),
    limit: z.string().regex(/^\d{1,3}$/).optional(),
    status: z.string().max(20).optional(),
    role: z.string().max(20).optional(),
    search: z.string().max(100).optional(),
  });
