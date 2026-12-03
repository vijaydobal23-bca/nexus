import { Router } from "express";
import {
  getAccountRequests,
  approveAccountRequest,
  rejectAccountRequest,
} from "../controllers/admin.controller.js";
import { authenticate, identifyAdmin } from "../middlewares/auth.middleware.js";

const adminRouter = Router();

adminRouter.use(authenticate, identifyAdmin);

adminRouter.get("/requests", getAccountRequests);
adminRouter.patch("/requests/:id/approve", approveAccountRequest);
adminRouter.patch("/requests/:id/reject", rejectAccountRequest);

export default adminRouter;
