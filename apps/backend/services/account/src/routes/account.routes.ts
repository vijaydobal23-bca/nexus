import { Router } from "express";
import {
  requestAccount,
  getMyAccounts,
  getAccountByIdentifier,
} from "../controllers/account.controller.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const accountRouter = Router();

accountRouter.post("/request", authenticate, requestAccount);
accountRouter.get("/my-accounts", authenticate, getMyAccounts);
accountRouter.get("/:identifier", authenticate, getAccountByIdentifier);

export default accountRouter;
