import { Router } from "express";
import {
  createTransaction,
  createInitialFundsTransaction,
  getMyTransactionsController,
  getTransactionById,
} from "../controllers/transaction.controller.js";
import {
  authenticate,
  identifyStaff,
  identifyUser,
} from "../middlewares/auth.middleware.js";

const transactionRouter = Router();

transactionRouter.post("/", authenticate, identifyUser, createTransaction);
transactionRouter.post("/transfer", authenticate, identifyUser, createTransaction);
transactionRouter.post(
  "/system/initial-funds",
  authenticate,
  identifyStaff,
  createInitialFundsTransaction
);
transactionRouter.post(
  "/deposit",
  authenticate,
  identifyStaff,
  createInitialFundsTransaction
);
transactionRouter.get("/", authenticate, getMyTransactionsController);
transactionRouter.get("/my-transactions", authenticate, getMyTransactionsController);
transactionRouter.get("/:id", authenticate, getTransactionById);

export default transactionRouter;
