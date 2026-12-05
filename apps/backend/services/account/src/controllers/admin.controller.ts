import crypto from "node:crypto";
import { Request, Response } from "express";
import mongoose from "mongoose";
import {
  CacheNs,
  CacheTtl,
  cache,
  invalidateAccountChange,
  offsetPagination,
  parseOffsetPagination,
} from "@nexus/common";
import accountModel from "../model/account.model.js";
import { AccountStatus, UserRole } from "../types/account.types.js";

const VALID_STATUSES: AccountStatus[] = [
  "PENDING",
  "ACTIVE",
  "FROZEN",
  "CLOSED",
  "REJECTED",
];

const ACCOUNT_NUMBER_ATTEMPTS = 5;

function generateAccountNumberCandidate(): string {
  // randomInt's upper bound is exclusive: this yields exactly 10 digits.
  return `NXBK${crypto.randomInt(1_000_000_000, 10_000_000_000)}`;
}

function isDuplicateAccountNumberError(error: any): boolean {
  return error?.code === 11000 && Boolean(error?.keyPattern?.assignedAccountNumber);
}

/**
 * Explains why a guarded PENDING -> X update matched nothing: the request is
 * missing, or another admin already decided it.
 */
async function respondToStaleDecision(res: Response, id: string) {
  const current = await accountModel.findOne({ _id: id, systemAccount: { $ne: true } });
  if (!current) {
    return res.status(404).json({ message: "Account request not found" });
  }
  return res.status(400).json({
    message: `Account request is already ${current.status}`,
  });
}

/**
 * GET /api/account/admin/requests?status=PENDING|...|ALL&page=1&limit=20
 * Staff request queue, paginated and cached. Any request/approve/reject bumps
 * the namespace, so staff never see a decided request as still pending.
 */
export const getAccountRequests = async (req: Request, res: Response) => {
  try {
    const statusParam = req.query.status
      ? String(req.query.status).toUpperCase()
      : "PENDING";

    const filter: Record<string, unknown> = { systemAccount: { $ne: true } };

    if (statusParam !== "ALL") {
      if (!VALID_STATUSES.includes(statusParam as AccountStatus)) {
        return res.status(400).json({
          message: `Invalid status. Allowed: ${VALID_STATUSES.join(", ")}, ALL`,
        });
      }
      filter.status = statusParam;
    }

    const paging = parseOffsetPagination(req, 20, 100);
    const body = await cache.wrapVersioned(
      "account_requests",
      [CacheNs.accountRequests],
      `account-requests:${statusParam}:${paging.page}:${paging.limit}`,
      CacheTtl.accountRequests,
      async () => {
        const [requests, total] = await Promise.all([
          accountModel
            .find(filter)
            .select("-__v")
            .sort({ createdAt: -1 })
            .skip(paging.skip)
            .limit(paging.limit)
            .lean(),
          accountModel.countDocuments(filter),
        ]);
        return { requests, pagination: offsetPagination(paging, total) };
      }
    );

    return res.status(200).json(body);
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

/** GET /api/account/admin/requests/stats - request counts per status (one aggregation, cached). */
export const getAccountRequestStats = async (_req: Request, res: Response) => {
  try {
    const counts = await cache.wrapVersioned(
      "account_request_stats",
      [CacheNs.accountRequests],
      "account-requests:stats",
      CacheTtl.accountRequestStats,
      async () => {
        const rows = await accountModel.aggregate<{ _id: AccountStatus; count: number }>([
          { $match: { systemAccount: { $ne: true } } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ]);
        const result: Record<string, number> = Object.fromEntries(VALID_STATUSES.map((s) => [s, 0]));
        for (const row of rows) result[row._id] = row.count;
        result.TOTAL = rows.reduce((sum, row) => sum + row.count, 0);
        return result;
      }
    );
    return res.status(200).json({ counts });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const approveAccountRequest = async (req: Request, res: Response) => {
  if (req.user?.role !== UserRole.MANAGER) {
    return res.status(403).json({
      message: "Forbidden: only admin can approve account requests",
    });
  }

  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid account request ID" });
    }

    // The status guard makes approval atomic: of two concurrent approvals only
    // one matches, so a request can never be issued two account numbers.
    for (let attempt = 0; attempt < ACCOUNT_NUMBER_ATTEMPTS; attempt++) {
      let account;
      try {
        account = await accountModel.findOneAndUpdate(
          { _id: id, status: "PENDING", systemAccount: { $ne: true } },
          {
            $set: {
              status: "ACTIVE",
              assignedAccountNumber: generateAccountNumberCandidate(),
              approvedBy: new mongoose.Types.ObjectId(req.user.id),
              approvedAt: new Date(),
            },
            $unset: { rejectionReason: 1, rejectedBy: 1, rejectedAt: 1 },
          },
          { new: true, runValidators: true }
        );
      } catch (error) {
        if (isDuplicateAccountNumberError(error)) continue;
        throw error;
      }

      if (!account) return respondToStaleDecision(res, id);
      await invalidateAccountChange(account.user);

      return res.status(200).json({
        message: "Account request approved successfully",
        account,
      });
    }

    return res.status(503).json({
      message: "Unable to generate a unique account number, please retry",
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const rejectAccountRequest = async (req: Request, res: Response) => {
  if (req.user?.role !== UserRole.MANAGER) {
    return res.status(403).json({
      message: "Forbidden: only admin can reject account requests",
    });
  }

  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: "Invalid account request ID" });
    }

    const rawReason = req.body?.reason;
    const reason =
      typeof rawReason === "string" && rawReason.trim()
        ? rawReason.trim().slice(0, 500)
        : "Rejected by admin";

    const account = await accountModel.findOneAndUpdate(
      { _id: id, status: "PENDING", systemAccount: { $ne: true } },
      {
        $set: {
          status: "REJECTED",
          rejectionReason: reason,
          rejectedBy: new mongoose.Types.ObjectId(req.user.id),
          rejectedAt: new Date(),
        },
      },
      { new: true, runValidators: true }
    );

    if (!account) return respondToStaleDecision(res, id);
    await invalidateAccountChange(account.user);

    return res.status(200).json({
      message: "Account request rejected successfully",
      account,
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const initSystemAccount = async (req: Request, res: Response) => {
  if (req.user?.role !== UserRole.MANAGER) {
    return res.status(403).json({
      message: "Forbidden: only admin can initialize the system vault account",
    });
  }

  try {
    const existing = await accountModel.findOne({ systemAccount: true });
    if (existing) {
      return res.status(200).json({
        message: "System vault account already initialized",
        account: existing,
      });
    }

    const systemAccount = await accountModel.create({
      user: new mongoose.Types.ObjectId(req.user.id),
      picture: req.body?.picture || "system-vault",
      accountType: "CURRENT",
      status: "ACTIVE",
      systemAccount: true,
      approvedBy: new mongoose.Types.ObjectId(req.user.id),
      approvedAt: new Date(),
    });
    await invalidateAccountChange(systemAccount.user);

    return res.status(201).json({
      message: "System vault account initialized successfully",
      account: systemAccount,
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};
