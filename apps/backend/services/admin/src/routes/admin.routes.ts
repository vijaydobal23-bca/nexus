import { Router } from "express";
import {
  approveAccountRequest,
  createEmployee,
  createEmployeeAsync,
  decideAccountRequestAsync,
  deleteEmployee,
  getAccountRequests,
  getAccountRequestStats,
  getAuditLogs,
  getEmployees,
  getUsers,
  initSystemAccount,
  rejectAccountRequest,
} from "../controllers/admin.controller.js";
import { authenticate, identifyAdmin } from "../middlewares/auth.middleware.js";

const adminRouter = Router();

adminRouter.use(authenticate, identifyAdmin);

adminRouter.post("/create-employee", createEmployee);
adminRouter.post("/employees", createEmployee);
adminRouter.post("/employees/async", createEmployeeAsync);
adminRouter.get("/employees", getEmployees);
adminRouter.get("/users", getUsers);
adminRouter.delete("/employees/:id", deleteEmployee);

adminRouter.post("/system-account", initSystemAccount);
adminRouter.get("/account-requests", getAccountRequests);
adminRouter.get("/account-requests/stats", getAccountRequestStats);
adminRouter.patch("/account-requests/:id/approve", approveAccountRequest);
adminRouter.patch("/account-requests/:id/reject", rejectAccountRequest);
adminRouter.post("/account-requests/:id/decision-async", decideAccountRequestAsync);

adminRouter.get("/audit-logs", getAuditLogs);

export default adminRouter;
