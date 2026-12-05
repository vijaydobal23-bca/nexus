import { Router } from "express";
import { validate } from "@nexus/common";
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
import {
  decisionSchema,
  employeeShape,
  listQuery,
  objectIdParam,
  rejectSchema,
} from "../validation/admin.schemas.js";

const adminRouter = Router();

// Every route: valid access token AND the manager (admin) role.
adminRouter.use(authenticate, identifyAdmin);

adminRouter.post("/create-employee", validate({ body: employeeShape }), createEmployee);
adminRouter.post("/employees", validate({ body: employeeShape }), createEmployee);
adminRouter.post("/employees/async", validate({ body: employeeShape }), createEmployeeAsync);
adminRouter.get("/employees", validate({ query: listQuery }), getEmployees);
adminRouter.get("/users", validate({ query: listQuery }), getUsers);
adminRouter.delete("/employees/:id", validate({ params: objectIdParam }), deleteEmployee);

adminRouter.post("/system-account", initSystemAccount);
adminRouter.get("/account-requests", validate({ query: listQuery }), getAccountRequests);
adminRouter.get("/account-requests/stats", getAccountRequestStats);
adminRouter.patch("/account-requests/:id/approve", validate({ params: objectIdParam }), approveAccountRequest);
adminRouter.patch(
  "/account-requests/:id/reject",
  validate({ params: objectIdParam, body: rejectSchema }),
  rejectAccountRequest
);
adminRouter.post(
  "/account-requests/:id/decision-async",
  validate({ params: objectIdParam, body: decisionSchema }),
  decideAccountRequestAsync
);

adminRouter.get("/audit-logs", validate({ query: listQuery }), getAuditLogs);

export default adminRouter;
