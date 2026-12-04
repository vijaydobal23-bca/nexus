import { Router } from "express";
import {
  depositCash,
  getCustomerAccount,
  getCustomerBalance,
  getPendingAccountRequests,
} from "../controllers/employee.controller.js";
import { authenticate, identifyStaff } from "../middlewares/auth.middleware.js";

const employeeRouter = Router();

employeeRouter.use(authenticate, identifyStaff);

employeeRouter.get("/account-requests", getPendingAccountRequests);
employeeRouter.get("/accounts/:identifier", getCustomerAccount);
employeeRouter.get("/accounts/:identifier/balance", getCustomerBalance);
employeeRouter.post("/deposit", depositCash);

export default employeeRouter;
