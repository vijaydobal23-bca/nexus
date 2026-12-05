import { Router } from "express";
import { validate } from "@nexus/common";
import {
  requestAccount,
  getMyAccounts,
  getAccountByIdentifier,
  getAccountBalance,
} from "../controllers/account.controller.js";
import { authenticate, identifyUser } from "../middlewares/auth.middleware.js";
import { identifierParam, requestAccountSchema } from "../validation/account.schemas.js";

const accountRouter = Router();

// Every route needs a valid access token.
accountRouter.use(authenticate);

// Customers only.
accountRouter.post("/", identifyUser, validate({ body: requestAccountSchema }), requestAccount);
accountRouter.post("/request", identifyUser, validate({ body: requestAccountSchema }), requestAccount);

// Own accounts (scoped to req.user in the controller).
accountRouter.get("/", getMyAccounts);
accountRouter.get("/my-accounts", getMyAccounts);

// Owner or staff: ownership is enforced by findAuthorizedAccount.
accountRouter.get("/:identifier/balance", validate({ params: identifierParam }), getAccountBalance);
accountRouter.get("/:identifier", validate({ params: identifierParam }), getAccountByIdentifier);

export default accountRouter;
