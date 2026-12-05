import { Request, Response } from "express";
import { CacheKeys, CacheTtl, cache, invalidateAccountChange } from "@nexus/common";
import accountModel, { cachedBalance } from "../model/account.model.js";
import { IAccountDocument, UserRole } from "../types/account.types.js";

async function findAuthorizedAccount(
  req: Request,
  res: Response
): Promise<IAccountDocument | null> {
  const identifier = String(req.params.identifier);
  const account = await accountModel.findNonSystemByIdentifier(identifier);

  if (!account) {
    res.status(404).json({ message: "Account not found" });
    return null;
  }

  const isPrivileged =
    req.user?.role === UserRole.MANAGER || req.user?.role === UserRole.EMPLOYEE;
  if (!isPrivileged && account.user.toString() !== req.user?.id) {
    res.status(403).json({ message: "Forbidden" });
    return null;
  }

  return account;
}

export const requestAccount = async (req: Request, res: Response) => {
  try {
    const { picture, accountType, branch, currency } = req.body;

    if (!picture) {
      return res.status(400).json({ message: "Profile picture is required" });
    }

    const type = accountType ? String(accountType).toUpperCase() : "SAVINGS";
    if (type !== "SAVINGS" && type !== "CURRENT") {
      return res.status(400).json({ message: "Account type must be SAVINGS or CURRENT" });
    }

    const existingAccount = await accountModel.findOne({
      user: req.user!.id,
      accountType: type,
      status: { $in: ["PENDING", "ACTIVE"] },
    });
    if (existingAccount) {
      return res.status(409).json({
        message:
          existingAccount.status === "PENDING"
            ? "You already have a pending account creation request for this account type"
            : "You already have an active account of this type",
      });
    }

    const account = await accountModel.create({
      user: req.user!.id,
      picture,
      accountType: type,
      ...(branch ? { branch } : {}),
      ...(currency ? { currency: String(currency).toUpperCase() } : {}),
    });
    await invalidateAccountChange(req.user!.id);

    return res.status(201).json({
      message: "Account creation request submitted successfully",
      account,
    });
  } catch (error: any) {
    if (error.name === "ValidationError") {
      return res.status(400).json({ message: error.message });
    }
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getMyAccounts = async (req: Request, res: Response) => {
  try {
    const userId = req.user!.id;
    // The account list changes rarely (request/approve/reject invalidate it);
    // balances are cached per account and dropped after every posting.
    const accounts = await cache.wrap(
      "user_accounts",
      CacheKeys.userAccounts(userId),
      CacheTtl.userAccounts,
      () => accountModel.find({ user: userId }).select("-__v").sort({ createdAt: -1 }).lean()
    );

    const accountsWithBalance = await Promise.all(
      accounts.map(async (account) => ({
        ...account,
        balance: account.status === "ACTIVE" ? await cachedBalance(account._id) : 0,
      }))
    );

    return res.status(200).json({ accounts: accountsWithBalance });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getAccountByIdentifier = async (req: Request, res: Response) => {
  try {
    const account = await findAuthorizedAccount(req, res);
    if (!account) return;
    return res.status(200).json({ account });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};

export const getAccountBalance = async (req: Request, res: Response) => {
  try {
    const account = await findAuthorizedAccount(req, res);
    if (!account) return;

    const balance = await cachedBalance(account._id);
    return res.status(200).json({ accountId: account._id, balance });
  } catch {
    return res.status(500).json({ message: "Internal server error" });
  }
};
