import { auth } from "../platform.js";
import { UserRole } from "../types/admin.types.js";

/** Token verification is shared with every service through @nexus/common. */
export const { authenticate, authorize } = auth;

export const identifyAdmin = authorize(UserRole.MANAGER);
export const identifyEmployee = authorize(UserRole.EMPLOYEE);
export const identifyStaff = authorize(UserRole.MANAGER, UserRole.EMPLOYEE);
