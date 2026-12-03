import mongoose, { ClientSession } from "mongoose";
import { IAccountDocument, IAccountModel } from "../types/account.types.js";

const accountSchema = new mongoose.Schema<IAccountDocument, IAccountModel>(
  {
    // User ID received through RabbitMQ from Auth Service
    user: {
      type: mongoose.Schema.Types.ObjectId,
      required: [true, "User ID is required"],
      index: true,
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
      index: true,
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

// Calculate balance using ledger entries
accountSchema.methods.getBalance = async function (
  session: ClientSession | null = null
): Promise<number> {
  const pipeline = [
    {
      $match: {
        account: this._id,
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

  const ledgerCollection = mongoose.connection.collection("ledgers");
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
