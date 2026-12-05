import { Router } from "express";
import { validate } from "@nexus/common";
import {
  createTransaction,
  createInitialFundsTransaction,
  getMyTransactionsController,
  getTransactionById,
} from "../controllers/transaction.controller.js";
import { authenticate, identifyStaff, identifyUser } from "../middlewares/auth.middleware.js";
import {
  depositSchema,
  historyQuery,
  transactionIdParam,
  transferSchema,
} from "../validation/transaction.schemas.js";

const transactionRouter = Router();

// Every route needs a valid access token.
transactionRouter.use(authenticate);

// Customers move money from their own accounts (ownership checked in the controller).
transactionRouter.post("/", identifyUser, validate({ body: transferSchema }), createTransaction);
transactionRouter.post("/transfer", identifyUser, validate({ body: transferSchema }), createTransaction);

// Staff record counter cash deposits.
transactionRouter.post(
  "/system/initial-funds",
  identifyStaff,
  validate({ body: depositSchema }),
  createInitialFundsTransaction
);
transactionRouter.post("/deposit", identifyStaff, validate({ body: depositSchema }), createInitialFundsTransaction);

// Own history; a single transaction is visible to its participants and staff only.
transactionRouter.get("/", validate({ query: historyQuery }), getMyTransactionsController);
transactionRouter.get("/my-transactions", validate({ query: historyQuery }), getMyTransactionsController);
transactionRouter.get("/:id", validate({ params: transactionIdParam }), getTransactionById);

export default transactionRouter;
