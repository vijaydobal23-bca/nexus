import { Request, Response } from "express";
import mongoose from "mongoose";
import { CacheNs, CacheTtl, cache, offsetPagination } from "@nexus/common";
import userModel from "../model/user.model.js";
import { UserRole, UserStatus } from "../types/user.types.js";

const STAFF_ROLES: UserRole[] = [UserRole.EMPLOYEE, UserRole.MANAGER];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_PAGE_SIZE = 100;

function toPublicUser(user: {
  _id: unknown;
  name: string;
  email: string;
  role: UserRole;
  status?: UserStatus;
  createdAt?: Date;
}) {
  return {
    id: String(user._id),
    _id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    status: user.status ?? UserStatus.ACTIVE,
    createdAt: user.createdAt,
  };
}

function parsePagination(req: Request) {
  const page = Math.max(1, Number.parseInt(String(req.query.page ?? "1"), 10) || 1);
  const limit = Math.min(
    MAX_PAGE_SIZE,
    Math.max(1, Number.parseInt(String(req.query.limit ?? "50"), 10) || 50)
  );
  return { page, limit, skip: (page - 1) * limit };
}

/**
 * Creates a staff credential. It never modifies an existing user: the previous
 * behaviour of overwriting the password/role of whatever account owned the email
 * allowed an admin to silently take over any customer's login.
 */
export const createEmployee = async (req: Request, res: Response) => {
  try {
    const { name, email, password, role } = req.body ?? {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      typeof role !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({ message: "Name, email, password and role are required" });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      return res.status(400).json({ message: "Please provide a valid email" });
    }

    const targetRole = role.trim().toLowerCase() as UserRole;
    if (!STAFF_ROLES.includes(targetRole)) {
      return res.status(400).json({
        message: `Invalid role. Allowed roles: ${STAFF_ROLES.join(", ")}`,
      });
    }

    if (await userModel.exists({ email: normalizedEmail })) {
      return res.status(409).json({
        message: "A user with this email already exists. Existing accounts cannot be overwritten.",
      });
    }

    const employee = await userModel.create({
      name: name.trim(),
      email: normalizedEmail,
      password,
      role: targetRole,
      status: UserStatus.ACTIVE,
      createdBy: req.user!.id,
    });
    await cache.bump(CacheNs.users);

    return res.status(201).json({
      message: "Employee created successfully",
      user: toPublicUser(employee),
    });
  } catch (error: any) {
    if (error?.code === 11000) {
      return res.status(409).json({
        message: "A user with this email already exists. Existing accounts cannot be overwritten.",
      });
    }
    if (error?.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const listEmployees = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = parsePagination(req);
    const filter: Record<string, unknown> = { role: { $in: STAFF_ROLES } };

    const status = req.query.status ? String(req.query.status).toUpperCase() : "ACTIVE";
    if (status === "ACTIVE") filter.status = { $ne: UserStatus.DISABLED };
    else if (status === "DISABLED") filter.status = UserStatus.DISABLED;
    else if (status !== "ALL") {
      return res.status(400).json({ message: "status must be ACTIVE, DISABLED or ALL" });
    }

    const body = await cache.wrapVersioned(
      "staff_lists",
      [CacheNs.users],
      `employees:${status}:${page}:${limit}`,
      CacheTtl.staffLists,
      async () => {
        const [employees, total] = await Promise.all([
          userModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
          userModel.countDocuments(filter),
        ]);
        return {
          employees: employees.map(toPublicUser),
          pagination: offsetPagination({ page, limit, skip }, total),
        };
      }
    );

    return res.status(200).json(body);
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const listUsers = async (req: Request, res: Response) => {
  try {
    const { page, limit, skip } = parsePagination(req);
    const filter: Record<string, unknown> = {};

    if (req.query.role !== undefined) {
      const role = String(req.query.role).toLowerCase() as UserRole;
      if (!Object.values(UserRole).includes(role)) {
        return res.status(400).json({
          message: `Invalid role. Allowed roles: ${Object.values(UserRole).join(", ")}`,
        });
      }
      filter.role = role;
    }

    if (req.query.search !== undefined) {
      const search = String(req.query.search).trim().slice(0, 100);
      if (search) {
        // Escape regex metacharacters so user input is matched literally.
        const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ name: pattern }, { email: pattern }];
      }
    }

    const body = await cache.wrapVersioned(
      "staff_lists",
      [CacheNs.users],
      `users:${String(filter.role ?? "any")}:${String(req.query.search ?? "").trim().slice(0, 100).toLowerCase()}:${page}:${limit}`,
      CacheTtl.staffLists,
      async () => {
        const [users, total] = await Promise.all([
          userModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
          userModel.countDocuments(filter),
        ]);
        return {
          users: users.map(toPublicUser),
          pagination: offsetPagination({ page, limit, skip }, total),
        };
      }
    );

    return res.status(200).json(body);
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

/**
 * Soft-disables a staff member: the record is kept for audit history, the
 * refresh token is revoked and future logins/refreshes are refused.
 */
export const disableEmployee = async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid employee ID" });
    }
    if (id === req.user!.id) {
      return res.status(400).json({ message: "You cannot disable your own account" });
    }

    const employee = await userModel.findOneAndUpdate(
      { _id: id, role: { $in: STAFF_ROLES } },
      {
        $set: {
          status: UserStatus.DISABLED,
          disabledAt: new Date(),
          disabledBy: req.user!.id,
        },
        $unset: { refreshToken: 1 },
      },
      { new: true }
    );

    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    await cache.bump(CacheNs.users);

    return res.status(200).json({
      message: "Employee disabled successfully",
      user: toPublicUser(employee),
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};
