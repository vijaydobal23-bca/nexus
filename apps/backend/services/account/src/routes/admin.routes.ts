import { Router } from "express";
import { validate } from "@nexus/common";
import {
  getAccountRequests,
  getAccountRequestStats,
  approveAccountRequest,
  rejectAccountRequest,
  initSystemAccount,
} from "../controllers/admin.controller.js";
import { authenticate, authorize, identifyAdmin } from "../middlewares/auth.middleware.js";
import { UserRole } from "../types/account.types.js";
import {
  objectIdParam,
  rejectSchema,
  requestListQuery,
  systemAccountSchema,
} from "../validation/account.schemas.js";

const adminRouter = Router();
const identifyStaff = authorize(UserRole.MANAGER, UserRole.EMPLOYEE);

adminRouter.use(authenticate);

// Staff (manager or employee): read the request queue.
adminRouter.get("/requests", identifyStaff, validate({ query: requestListQuery }), getAccountRequests);
adminRouter.get("/requests/stats", identifyStaff, getAccountRequestStats);

// Manager (admin) only: decisions and the system vault.
adminRouter.post("/system-account", identifyAdmin, validate({ body: systemAccountSchema }), initSystemAccount);
adminRouter.patch("/requests/:id/approve", identifyAdmin, validate({ params: objectIdParam }), approveAccountRequest);
adminRouter.patch(
  "/requests/:id/reject",
  identifyAdmin,
  validate({ params: objectIdParam, body: rejectSchema }),
  rejectAccountRequest
);

export default adminRouter;
