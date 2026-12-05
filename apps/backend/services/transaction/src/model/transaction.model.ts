import mongoose, { Model } from "mongoose";
import { ITransactionDocument } from "../types/transaction.types.js";

const transactionSchema = new mongoose.Schema<ITransactionDocument>(
  {
    // Indexed by the compound history indexes below (fromAccount/toAccount prefix).
    fromAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      required: [true, "Transaction must be associated with a from account"],
    },

    toAccount: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      required: [true, "Transaction must be associated with a from account"],
    },

    status: {
      type: String,
      enum: {
        values: ["PENDING", "COMPLETED", "FAILED", "REVERSED"],
        message: "Status can be either PENDING , COMPLETED , FAILED , REVERSED",
      },
      default: "PENDING",
    },

    amount: {
      type: Number,
      required: [true, "AMount is required for creating a transaction"],
      min: [0, "Transaction amount cannot be negative"],
    },

    idempotencyKey: {
      type: String,
      required: [true, "Idempotency key is required for creating rransaction"],
      index: true,
      unique: true,
    },

    transactionId: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },

    type: {
      type: String,
      enum: ["TRANSFER", "DEPOSIT"],
      default: "TRANSFER",
      index: true,
    },

    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },

    targetUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      index: true,
    },

    cashConfirmed: {
      type: Boolean,
      default: false,
    },

    note: {
      type: String,
      trim: true,
      maxlength: 200,
    },

    failureReason: {
      type: String,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Transaction history: { $or: [{ fromAccount: {$in} }, { toAccount: {$in} }] }
// sorted newest first (_id desc) and paged by an _id cursor. Each $or branch
// walks its own index already in sort order (SORT_MERGE, no in-memory sort),
// and the cursor turns deep pages into an index range scan instead of a skip.
transactionSchema.index({ fromAccount: 1, _id: -1 });
transactionSchema.index({ toAccount: 1, _id: -1 });

const transactionModel: Model<ITransactionDocument> = mongoose.model<ITransactionDocument>(
  "transaction",
  transactionSchema
);

export default transactionModel;
