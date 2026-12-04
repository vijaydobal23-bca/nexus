import { Router } from "express";
import {
  requestAccount,
  getMyAccounts,
  getAccountByIdentifier,
  getAccountBalance,
} from "../controllers/account.controller.js";
import { authenticate, identifyUser } from "../middlewares/auth.middleware.js";

const accountRouter = Router();

accountRouter.post("/", authenticate, identifyUser, requestAccount);
accountRouter.post("/request", authenticate, identifyUser, requestAccount);
accountRouter.get("/", authenticate, getMyAccounts);
accountRouter.get("/my-accounts", authenticate, getMyAccounts);
accountRouter.get("/:identifier/balance", authenticate, getAccountBalance);
accountRouter.get("/:identifier", authenticate, getAccountByIdentifier);

export default accountRouter;
