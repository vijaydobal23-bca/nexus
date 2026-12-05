import { Router } from "express";
import {
  getAccountRequests,
  getAccountRequestStats,
  approveAccountRequest,
  rejectAccountRequest,
  initSystemAccount,
} from "../controllers/admin.controller.js";
import { authenticate, authorize, identifyAdmin } from "../middlewares/auth.middleware.js";
import { UserRole } from "../types/account.types.js";

const adminRouter = Router();

adminRouter.use(authenticate);

adminRouter.post("/system-account", identifyAdmin, initSystemAccount);
adminRouter.get(
  "/requests",
  authorize(UserRole.MANAGER, UserRole.EMPLOYEE),
  getAccountRequests
);
adminRouter.get(
  "/requests/stats",
  authorize(UserRole.MANAGER, UserRole.EMPLOYEE),
  getAccountRequestStats
);
adminRouter.patch("/requests/:id/approve", identifyAdmin, approveAccountRequest);
adminRouter.patch("/requests/:id/reject", identifyAdmin, rejectAccountRequest);

export default adminRouter;
