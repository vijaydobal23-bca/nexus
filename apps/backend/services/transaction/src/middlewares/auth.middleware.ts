import { auth } from "../platform.js";
import { UserRole } from "../types/transaction.types.js";

/** Token verification is shared with every service through @nexus/common. */
export const { authenticate, authorize } = auth;

export const identifyUser = authorize(UserRole.USER);
export const identifyStaff = authorize(UserRole.MANAGER, UserRole.EMPLOYEE);
export const identifyAdmin = authorize(UserRole.MANAGER);
