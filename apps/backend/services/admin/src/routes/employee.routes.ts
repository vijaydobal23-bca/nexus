import { Router } from "express";
import { validate } from "@nexus/common";
import {
  depositCash,
  getCustomerAccount,
  getCustomerBalance,
  getPendingAccountRequests,
} from "../controllers/employee.controller.js";
import { getAccountRequestStats } from "../controllers/admin.controller.js";
import { authenticate, identifyStaff } from "../middlewares/auth.middleware.js";
import { depositSchema, identifierParam, listQuery } from "../validation/admin.schemas.js";

const employeeRouter = Router();

// Every route: valid access token AND a staff role (employee or manager).
employeeRouter.use(authenticate, identifyStaff);

employeeRouter.get("/account-requests", validate({ query: listQuery }), getPendingAccountRequests);
employeeRouter.get("/account-requests/stats", getAccountRequestStats);
employeeRouter.get("/accounts/:identifier", validate({ params: identifierParam }), getCustomerAccount);
employeeRouter.get("/accounts/:identifier/balance", validate({ params: identifierParam }), getCustomerBalance);
employeeRouter.post("/deposit", validate({ body: depositSchema }), depositCash);

export default employeeRouter;
