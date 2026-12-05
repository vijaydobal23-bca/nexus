import { Request, Response } from "express";
import mongoose from "mongoose";
import accountModel from "../model/account.model.js";
import legerModel from "../model/ledger.model.js";
import transactionModel from "../model/transaction.model.js";
import { ITransactionDocument, UserRole } from "../types/transaction.types.js";
import { enqueueEvents } from "@nexus/common/messaging";
import {
  AppError,
  CacheNs,
  CacheTtl,
  afterCursor,
  cache,
  cursorPage,
  decodeCursor,
  invalidateAfterPosting,
  parseLimit,
} from "@nexus/common";
import { outboxRelay, transactionCompletedEvent } from "../messaging/events.js";
import {
  generateReferenceId,
  parseValidAmount,
} from "../utils/transaction.utils.js";

function respondExistingTransaction(res: Response, existing: ITransactionDocument) {
  if (existing.status === "COMPLETED") {
    return res.status(200).json({
      message: "Transaction already processed",
      duplicate: true,
      transaction: existing,
    });
  }

  if (existing.status === "PENDING") {
    return res.status(200).json({
      message: "Transaction is already processing",
      duplicate: true,
      transaction: existing,
    });
  }

  if (existing.status === "FAILED") {
    return res.status(400).json({
      message: existing.failureReason || "Transaction previously failed",
      duplicate: true,
      transaction: existing,
    });
  }

  if (existing.status === "REVERSED") {
    return res.status(500).json({
      message: "Transaction was reversed",
      duplicate: true,
      transaction: existing,
    });
  }

  return res.status(200).json({ transaction: existing });
}

async function recordFailedTransaction(payload: Record<string, unknown>) {
  try {
    const failed = await transactionModel.create({
      ...payload,
      status: "FAILED",
      transactionId: generateReferenceId(payload.type === "DEPOSIT" ? "DEP" : "TXN"),
    });
    // Failed attempts are listed in the history too.
    await cache.bump(
      ...[payload.initiatedBy, payload.targetUser]
        .filter(Boolean)
        .map((id) => CacheNs.userTransactions(String(id)))
    );
    return failed;
  } catch {
    return null;
  }
}

async function createDoubleEntryLedger(
  session: mongoose.ClientSession,
  fromAccountId: mongoose.Types.ObjectId,
  toAccountId: mongoose.Types.ObjectId,
  transactionId: mongoose.Types.ObjectId,
  amount: number
) {
  const debitEntry = new legerModel({
    account: fromAccountId,
    transaction: transactionId,
    type: "DEBIT",
    amount,
  });

  const creditEntry = new legerModel({
    account: toAccountId,
    transaction: transactionId,
    type: "CREDIT",
    amount,
  });

  await debitEntry.save({ session });
  await creditEntry.save({ session });
}

export async function createTransaction(req: Request, res: Response) {
  try {
    const userId = req.user!.id;
    const { fromAccount, toAccount, amount, idempotencyKey, note } = req.body || {};

    if (
      !toAccount ||
      typeof toAccount !== "string" ||
      !toAccount.trim() ||
      amount === undefined ||
      amount === null ||
      typeof idempotencyKey !== "string" ||
      !idempotencyKey.trim()
    ) {
      return res.status(400).json({
        message: "Receiver account, amount, and idempotencyKey are required",
        success: false,
      });
    }

    const parsedAmount = parseValidAmount(amount);
    if (parsedAmount === null) {
      return res.status(400).json({
        message:
          "Transfer amount must be a valid positive number (minimum ₹0.01, up to 2 decimal places)",
        success: false,
      });
    }

    let fromUserAccount;
    if (fromAccount !== undefined && fromAccount !== null && fromAccount !== "") {
      if (typeof fromAccount !== "string" || !mongoose.Types.ObjectId.isValid(fromAccount)) {
        return res.status(400).json({
          message: "Invalid sender account ID",
          success: false,
        });
      }
      fromUserAccount = await accountModel.findOne({
        _id: fromAccount,
        systemAccount: { $ne: true },
      });
      if (!fromUserAccount) {
        return res.status(400).json({
          message: "Sender account not found",
          success: false,
        });
      }
      if (fromUserAccount.user.toString() !== userId) {
        return res.status(403).json({
          message: "Forbidden: You do not own this source account",
          success: false,
        });
      }
    } else {
      fromUserAccount = await accountModel.findOne({
        user: userId,
        systemAccount: { $ne: true },
        status: { $ne: "REJECTED" },
      });
    }

    if (!fromUserAccount) {
      return res.status(400).json({
        message: "You do not have an approved bank account yet",
        success: false,
      });
    }

    if (fromUserAccount.status !== "ACTIVE") {
      return res.status(400).json({
        message: `Your account is ${fromUserAccount.status} and cannot send transfers`,
        success: false,
      });
    }

    const toUserAccount = await accountModel.findNonSystemByIdentifier(toAccount);
    if (!toUserAccount) {
      return res.status(400).json({
        message: "Invalid receiver User ID, Account ID, or Account Number",
        success: false,
      });
    }

    if (toUserAccount.status !== "ACTIVE") {
      return res.status(400).json({
        message: `Receiver account is ${toUserAccount.status} and cannot receive funds`,
        success: false,
      });
    }

    if (fromUserAccount._id.toString() === toUserAccount._id.toString()) {
      return res.status(400).json({
        message: "Cannot transfer money to your own account",
        success: false,
      });
    }

    const trimmedKey = idempotencyKey.trim();
    const existingTxn = await transactionModel.findOne({ idempotencyKey: trimmedKey });
    if (existingTxn) {
      if (existingTxn.initiatedBy && existingTxn.initiatedBy.toString() !== userId) {
        return res.status(403).json({
          message: "Idempotency key belongs to another user",
          success: false,
        });
      }
      return respondExistingTransaction(res, existingTxn);
    }

    const session = await mongoose.startSession();
    let transaction: ITransactionDocument;
    const cleanNote = typeof note === "string" && note.trim() ? note.trim() : undefined;

    try {
      session.startTransaction();

      // Acquire write lock on sender account document to prevent concurrent double-spending.
      const lockedSender = await accountModel.findOneAndUpdate(
        { _id: fromUserAccount._id, status: "ACTIVE" },
        { $inc: { __v: 1 } },
        { session, new: true }
      );

      if (!lockedSender) {
        await session.abortTransaction();
        return res.status(400).json({
          message: "Sender account is not active",
          success: false,
        });
      }

      const balance = await lockedSender.getBalance(session);
      if (balance < parsedAmount) {
        await session.abortTransaction();
        const failedTxn = await recordFailedTransaction({
          fromAccount: fromUserAccount._id,
          toAccount: toUserAccount._id,
          amount: parsedAmount,
          idempotencyKey: trimmedKey,
          type: "TRANSFER",
          initiatedBy: userId,
          targetUser: toUserAccount.user,
          note: cleanNote,
          failureReason: "Insufficient balance",
        });

        return res.status(400).json({
          message: "Insufficient balance",
          success: false,
          transaction: failedTxn,
        });
      }

      transaction = new transactionModel({
        fromAccount: fromUserAccount._id,
        toAccount: toUserAccount._id,
        amount: parsedAmount,
        idempotencyKey: trimmedKey,
        transactionId: generateReferenceId("TXN"),
        type: "TRANSFER",
        initiatedBy: userId,
        targetUser: toUserAccount.user,
        note: cleanNote,
        status: "PENDING",
      });

      await createDoubleEntryLedger(
        session,
        fromUserAccount._id,
        toUserAccount._id,
        transaction._id,
        parsedAmount
      );

      transaction.status = "COMPLETED";
      await transaction.save({ session });
      // Same transaction as the ledger lines: the event exists if and only if the money moved.
      await enqueueEvents([transactionCompletedEvent(transaction, req.user!)], { session });

      await session.commitTransaction();
    } catch (error: any) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }

      if (error.code === 11000) {
        const existing = await transactionModel.findOne({ idempotencyKey: trimmedKey });
        if (existing) {
          if (existing.initiatedBy && existing.initiatedBy.toString() !== userId) {
            return res.status(403).json({
              message: "Idempotency key belongs to another user",
              success: false,
            });
          }
          return respondExistingTransaction(res, existing);
        }
      }

      const isConflict =
        error.code === 112 ||
        (Array.isArray(error.errorLabels) &&
          error.errorLabels.includes("TransientTransactionError"));

      await recordFailedTransaction({
        fromAccount: fromUserAccount._id,
        toAccount: toUserAccount._id,
        amount: parsedAmount,
        idempotencyKey: `${trimmedKey}-FAILED-${Date.now()}`,
        type: "TRANSFER",
        initiatedBy: userId,
        targetUser: toUserAccount.user,
        note: cleanNote,
        failureReason: isConflict
          ? "Concurrent transaction conflict (rolled back safely)"
          : error.message || "Transaction failed and rolled back",
      });

      return res.status(isConflict ? 409 : 500).json({
        message: isConflict
          ? "Concurrent transfer detected and safely rolled back. Please retry."
          : "Transaction failed and was safely rolled back.",
        success: false,
      });
    } finally {
      await session.endSession();
    }

    outboxRelay?.kick();
    await invalidateAfterPosting({
      accountIds: [fromUserAccount._id, toUserAccount._id],
      userIds: [userId, fromUserAccount.user, toUserAccount.user],
    });

    const updatedBalance = await fromUserAccount.getBalance();

    return res.status(200).json({
      message: "Transaction completed successfully",
      success: true,
      balance: updatedBalance,
      transaction,
    });
  } catch {
    return res.status(500).json({
      message: "Unable to process transfer request",
      success: false,
    });
  }
}

export async function createInitialFundsTransaction(req: Request, res: Response) {
  try {
    if (
      !req.user ||
      (req.user.role !== UserRole.MANAGER && req.user.role !== UserRole.EMPLOYEE)
    ) {
      return res.status(403).json({
        message: "Forbidden: Only authorized bank staff can perform cash deposits",
        success: false,
      });
    }

    const userId = req.user.id;
    const { toAccount, amount, idempotencyKey, cashConfirmed, note } = req.body || {};

    if (
      !toAccount ||
      typeof toAccount !== "string" ||
      !toAccount.trim() ||
      amount === undefined ||
      amount === null ||
      typeof idempotencyKey !== "string" ||
      !idempotencyKey.trim()
    ) {
      return res.status(400).json({
        message: "Target user/account, deposit amount, and idempotencyKey are required",
        success: false,
      });
    }

    if (cashConfirmed !== true) {
      return res.status(400).json({
        message: "Employee confirmation that physical cash was received is required",
        success: false,
      });
    }

    const parsedAmount = parseValidAmount(amount);
    if (parsedAmount === null) {
      return res.status(400).json({
        message:
          "Deposit amount must be a valid positive number (minimum ₹0.01, up to 2 decimal places)",
        success: false,
      });
    }

    const toUserAccount = await accountModel.findNonSystemByIdentifier(toAccount);
    if (!toUserAccount) {
      return res.status(404).json({
        message: "Customer bank account not found",
        success: false,
      });
    }

    if (toUserAccount.status !== "ACTIVE") {
      return res.status(400).json({
        message: `Cannot deposit cash into an account with status ${toUserAccount.status}. Approve/activate the account first.`,
        success: false,
      });
    }

    const fromAccount =
      (await accountModel.findOne({ systemAccount: true, user: userId })) ||
      (await accountModel.findOne({ systemAccount: true }));

    if (!fromAccount) {
      return res.status(500).json({
        message: "Bank system vault account is not initialized",
        success: false,
      });
    }

    const trimmedKey = idempotencyKey.trim();
    const existing = await transactionModel.findOne({ idempotencyKey: trimmedKey });
    if (existing) {
      return respondExistingTransaction(res, existing);
    }

    const session = await mongoose.startSession();
    let transaction: ITransactionDocument;
    const cleanNote =
      typeof note === "string" && note.trim() ? note.trim() : "Branch Counter Cash Deposit";

    try {
      session.startTransaction();

      await accountModel.findOneAndUpdate(
        { _id: toUserAccount._id, status: "ACTIVE" },
        { $inc: { __v: 1 } },
        { session, new: true }
      );

      transaction = new transactionModel({
        fromAccount: fromAccount._id,
        toAccount: toUserAccount._id,
        amount: parsedAmount,
        idempotencyKey: trimmedKey,
        transactionId: generateReferenceId("DEP"),
        type: "DEPOSIT",
        initiatedBy: userId,
        targetUser: toUserAccount.user,
        cashConfirmed: true,
        note: cleanNote,
        status: "PENDING",
      });

      await createDoubleEntryLedger(
        session,
        fromAccount._id,
        toUserAccount._id,
        transaction._id,
        parsedAmount
      );

      transaction.status = "COMPLETED";
      await transaction.save({ session });
      // Same transaction as the ledger lines: the event exists if and only if the money moved.
      await enqueueEvents([transactionCompletedEvent(transaction, req.user!)], { session });

      await session.commitTransaction();
    } catch (error: any) {
      if (session.inTransaction()) {
        await session.abortTransaction();
      }

      if (error.code === 11000) {
        const dup = await transactionModel.findOne({ idempotencyKey: trimmedKey });
        if (dup) {
          return respondExistingTransaction(res, dup);
        }
      }

      await recordFailedTransaction({
        fromAccount: fromAccount._id,
        toAccount: toUserAccount._id,
        amount: parsedAmount,
        idempotencyKey: `${trimmedKey}-FAILED-${Date.now()}`,
        type: "DEPOSIT",
        initiatedBy: userId,
        targetUser: toUserAccount.user,
        cashConfirmed: true,
        note: cleanNote,
        failureReason: error.message || "Deposit failed and rolled back",
      });

      return res.status(500).json({
        message: "Cash deposit failed and was rolled back",
        success: false,
      });
    } finally {
      await session.endSession();
    }

    outboxRelay?.kick();
    await invalidateAfterPosting({
      accountIds: [fromAccount._id, toUserAccount._id],
      userIds: [userId, fromAccount.user, toUserAccount.user],
    });

    const newBalance = await toUserAccount.getBalance();

    return res.status(201).json({
      message: "Cash deposit completed successfully",
      success: true,
      balance: newBalance,
      transaction,
    });
  } catch {
    return res.status(500).json({
      message: "Unable to process cash deposit request",
      success: false,
    });
  }
}

const HISTORY_ACCOUNT_FIELDS = "assignedAccountNumber branch systemAccount user";
type Direction = "ALL" | "CREDIT" | "DEBIT";

async function loadTransactionPage(
  userId: string,
  limit: number,
  cursor: mongoose.Types.ObjectId | null,
  direction: Direction
) {
  const myAccounts = await accountModel
    .find({ user: userId, systemAccount: { $ne: true } })
    .select("_id")
    .lean();

  const accountIds = myAccounts.map((acc) => acc._id);
  if (accountIds.length === 0) {
    return { accountIds, transactions: [], pagination: { limit, hasMore: false, nextCursor: null } };
  }

  // The cursor condition sits inside each branch so both use their
  // { fromAccount|toAccount: 1, _id: -1 } index as a pure range scan.
  const after = afterCursor(cursor);
  const sent = { fromAccount: { $in: accountIds }, ...after };
  const received = { toAccount: { $in: accountIds }, ...after };
  const filter =
    direction === "CREDIT" ? received : direction === "DEBIT" ? sent : { $or: [sent, received] };

  const rows = await transactionModel
    .find(filter)
    .select("-idempotencyKey -__v")
    .sort({ _id: -1 })
    .limit(limit + 1)
    .populate({ path: "fromAccount", select: HISTORY_ACCOUNT_FIELDS })
    .populate({ path: "toAccount", select: HISTORY_ACCOUNT_FIELDS })
    .lean();

  const accountIdSet = new Set(accountIds.map(String));
  const { items, pagination } = cursorPage(rows, limit);
  const transactions = items.map((txn) => {
    const toAcc = txn.toAccount as unknown as { _id?: mongoose.Types.ObjectId } | null;
    const isCredit = Boolean(toAcc?._id && accountIdSet.has(String(toAcc._id)));
    return { ...txn, direction: isCredit ? "CREDIT" : "DEBIT" };
  });

  return { accountIds, transactions, pagination };
}

/**
 * GET /api/transaction/my-transactions?limit=20&cursor=<nextCursor>&direction=ALL|CREDIT|DEBIT
 * Newest first, cursor-paginated, cached per user. Any posting that touches
 * the user bumps their cache namespace, so a new transfer shows up at once.
 */
export async function getMyTransactionsController(req: Request, res: Response) {
  try {
    const userId = req.user!.id;
    const limit = parseLimit(req, 20, 100);
    const rawDirection = String(req.query.direction ?? "ALL").toUpperCase();
    if (rawDirection !== "ALL" && rawDirection !== "CREDIT" && rawDirection !== "DEBIT") {
      return res.status(400).json({ message: "direction must be ALL, CREDIT or DEBIT", success: false });
    }
    const direction = rawDirection as Direction;
    const cursor = decodeCursor(req.query.cursor);

    const page = await cache.wrapVersioned(
      "user_transactions",
      [CacheNs.userTransactions(userId)],
      `tx:${userId}:${direction}:${limit}:${cursor ?? "first"}`,
      CacheTtl.userTransactions,
      () => loadTransactionPage(userId, limit, cursor, direction)
    );

    return res.status(200).json({ success: true, ...page });
  } catch (error) {
    if (error instanceof AppError && error.status === 400) {
      return res.status(400).json({ message: error.message, success: false });
    }
    return res.status(500).json({
      message: "Failed to load transaction history",
      success: false,
    });
  }
}

export async function getTransactionById(req: Request, res: Response) {
  try {
    const id = String(req.params.id);
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id }
      : { transactionId: id };

    const transaction = await transactionModel
      .findOne(query)
      .select("-__v")
      .populate({ path: "fromAccount", select: HISTORY_ACCOUNT_FIELDS })
      .populate({ path: "toAccount", select: HISTORY_ACCOUNT_FIELDS })
      .lean();

    if (!transaction) {
      return res.status(404).json({ message: "Transaction not found", success: false });
    }

    const isPrivileged =
      req.user?.role === UserRole.MANAGER || req.user?.role === UserRole.EMPLOYEE;
    const isParticipant =
      transaction.initiatedBy?.toString() === req.user?.id ||
      transaction.targetUser?.toString() === req.user?.id;

    if (!isPrivileged && !isParticipant) {
      return res.status(403).json({ message: "Forbidden", success: false });
    }

    return res.status(200).json({ success: true, transaction });
  } catch {
    return res.status(500).json({ message: "Failed to fetch transaction", success: false });
  }
}
