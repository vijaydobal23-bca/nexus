import mongoose, { ClientSession } from "mongoose";
import { CacheKeys, CacheTtl, cache } from "@nexus/common";
import { IAccountDocument, IAccountModel } from "../types/account.types.js";

const accountSchema = new mongoose.Schema<IAccountDocument, IAccountModel>(
  {
    // User ID received through RabbitMQ from Auth Service
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, "User ID is required"],
      // Indexed by { user: 1, status: 1 } below (user is its prefix).
    },

    picture: {
      type: String,
      required: [true, "Profile picture is requried"],
    },

    // Actual bank account number generated after approval
    assignedAccountNumber: {
      type: String,
      unique: true,
      sparse: true,
      trim: true,
    },

    accountType: {
      type: String,
      enum: ["SAVINGS", "CURRENT"],
      default: "SAVINGS",
    },

    branch: {
      type: String,
      default: "Main Branch",
      trim: true,
    },

    ifscCode: {
      type: String,
      default: "NXBK0000101",
      trim: true,
    },

    status: {
      type: String,
      enum: {
        values: ["PENDING", "ACTIVE", "FROZEN", "CLOSED", "REJECTED"],
        message:
          "Status must be either PENDING, ACTIVE, FROZEN, CLOSED, or REJECTED",
      },
      default: "PENDING",
    },

    systemAccount: {
      type: Boolean,
      default: false,
      index: true,
    },

    // Employee ID from Employee/Auth Service
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
    },

    approvedAt: {
      type: Date,
    },

    // Admin who rejected the request (approvedBy is no longer reused for this)
    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
    },

    rejectedAt: {
      type: Date,
    },

    rejectionReason: {
      type: String,
      trim: true,
    },

    currency: {
      type: String,
      required: [true, "Currency is required"],
      default: "INR",
    },
  },
  { timestamps: true }
);

// Account lookup indexes
accountSchema.index({ user: 1, status: 1 });
// Staff request queue: filter by status, newest first, paged.
accountSchema.index({ status: 1, createdAt: -1 });
// "ALL" request list (no status filter), newest first.
accountSchema.index({ createdAt: -1 });

/**
 * Display balance, cached in Redis. The transaction service deletes the key
 * right after every posting commits; the TTL is only a safety net. Money
 * decisions never use this: they read the ledger inside their own transaction.
 */
export function cachedBalance(accountId: mongoose.Types.ObjectId | string): Promise<number> {
  const id = String(accountId);
  return cache.wrap("balance", CacheKeys.balance(id), CacheTtl.balance, () =>
    ledgerBalance(new mongoose.Types.ObjectId(id))
  );
}

// Balance from the ledger. Covered by the ledger's { account, type, amount } index.
export async function ledgerBalance(
  accountId: mongoose.Types.ObjectId,
  session: ClientSession | null = null
): Promise<number> {
  const pipeline = [
    {
      $match: {
        account: accountId,
      },
    },
    {
      $group: {
        _id: null,
        totalDebit: {
          $sum: {
            $cond: [{ $eq: ["$type", "DEBIT"] }, "$amount", 0],
          },
        },
        totalCredit: {
          $sum: {
            $cond: [{ $eq: ["$type", "CREDIT"] }, "$amount", 0],
          },
        },
      },
    },
  ];

  const ledgerCollection = mongoose.connection.collection("legers");
  const agg = ledgerCollection.aggregate(
    pipeline,
    session ? { session } : undefined
  );

  const balanceData = await agg.toArray();

  if (balanceData.length === 0) {
    return 0;
  }

  return (
    Math.round(
      (balanceData[0].totalCredit - balanceData[0].totalDebit) * 100
    ) / 100
  );
}

// Uncached balance from the ledger (kept for callers that need a fresh read).
accountSchema.methods.getBalance = function (session: ClientSession | null = null): Promise<number> {
  return ledgerBalance(this._id, session);
};

// Find account by MongoDB ID, User ID or assigned bank account number
accountSchema.statics.findNonSystemByIdentifier = async function (
  this: IAccountModel,
  identifier: string
) {
  const value = String(identifier || "").trim();

  if (!value) return null;

  if (mongoose.Types.ObjectId.isValid(value)) {
    return this.findOne({
      systemAccount: { $ne: true },
      status: { $ne: "REJECTED" },
      $or: [{ _id: value }, { user: value }],
    });
  }

  return this.findOne({
    systemAccount: { $ne: true },
    status: { $ne: "REJECTED" },
    assignedAccountNumber: value.toUpperCase(),
  });
};

const accountModel = mongoose.model<IAccountDocument, IAccountModel>(
  "Account",
  accountSchema
);

export default accountModel;
