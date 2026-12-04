import crypto from "node:crypto";
import { Request, Response } from "express";
import mongoose from "mongoose";
import accountModel from "../model/account.model.js";
import { AccountStatus, UserRole } from "../types/account.types.js";

const VALID_STATUSES: AccountStatus[] = [
  "PENDING",
  "ACTIVE",
  "FROZEN",
  "CLOSED",
  "REJECTED",
];

async function generateUniqueAccountNumber(): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const digits = crypto.randomInt(1000000000, 9999999999).toString();
    const candidate = `NXBK${digits}`;
    const exists = await accountModel.exists({ assignedAccountNumber: candidate });
    if (!exists) return candidate;
  }
  throw new Error("Unable to generate unique account number");
}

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

    const requests = await accountModel.find(filter).sort({ createdAt: -1 });
    return res.status(200).json({ requests });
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

    const account = await accountModel.findById(id);
    if (!account) {
      return res.status(404).json({ message: "Account request not found" });
    }

    if (account.status !== "PENDING") {
      return res.status(400).json({
        message: `Account request is already ${account.status}`,
      });
    }

    account.assignedAccountNumber =
      account.assignedAccountNumber ?? (await generateUniqueAccountNumber());
    account.status = "ACTIVE";
    account.approvedBy = new mongoose.Types.ObjectId(req.user.id);
    account.approvedAt = new Date();
    account.rejectionReason = undefined;

    await account.save();

    return res.status(200).json({
      message: "Account request approved successfully",
      account,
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

    const account = await accountModel.findById(id);
    if (!account) {
      return res.status(404).json({ message: "Account request not found" });
    }

    if (account.status !== "PENDING") {
      return res.status(400).json({
        message: `Account request is already ${account.status}`,
      });
    }

    const reason = req.body?.reason
      ? String(req.body.reason).trim()
      : "Rejected by admin";

    account.status = "REJECTED";
    account.approvedBy = new mongoose.Types.ObjectId(req.user.id);
    account.rejectionReason = reason;

    await account.save();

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

    return res.status(201).json({
      message: "System vault account initialized successfully",
      account: systemAccount,
    });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};
