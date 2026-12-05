import { auth } from "../platform.js";
import { UserRole } from "../types/account.types.js";

/** Token verification is shared with every service through @nexus/common. */
export const { authenticate, authorize } = auth;

export const identifyUser = authorize(UserRole.USER);
export const identifyEmployee = authorize(UserRole.EMPLOYEE);
export const identifyAdmin = authorize(UserRole.MANAGER);
