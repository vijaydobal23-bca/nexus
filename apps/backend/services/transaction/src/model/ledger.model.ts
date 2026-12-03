import mongoose, { Document, Model, Types } from "mongoose";

export type LedgerType = "CREDIT" | "DEBIT";

export interface ILedger {
  account: Types.ObjectId;
  transaction: Types.ObjectId;
  type: LedgerType;
  amount: number;
}

export interface ILedgerDocument extends ILedger, Document {}

const legerSchema = new mongoose.Schema<ILedgerDocument>(
  {
    account: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Account",
      required: [true, "leger must be associate with an account"],
      immutable: true,
    },

    transaction: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "transaction",
      required: [true, "Leger must be associated with a transaction"],
      index: true,
      immutable: true,
    },

    type: {
      type: String,
      enum: {
        values: ["CREDIT", "DEBIT"],
        message: "Type can be either CREDIT OR DEBIT",
      },
      required: [true, "Leger type is required"],
      immutable: true,
    },

    amount: {
      type: Number,
      required: [true, "Amount is required"],
      min: [0, "Amount cannot be negative"],
      immutable: true,
    },
  },
  { timestamps: true }
);

function preventLeggerModification(): never {
  throw new Error("Legger entries are immutable");
}

legerSchema.pre("findOneAndUpdate", preventLeggerModification);
legerSchema.pre("updateOne", { document: true, query: true }, preventLeggerModification);
legerSchema.pre("updateMany", preventLeggerModification);
legerSchema.pre("replaceOne", preventLeggerModification);
legerSchema.pre("deleteOne", { document: true, query: true }, preventLeggerModification);
legerSchema.pre("deleteMany", preventLeggerModification);
legerSchema.pre("findOneAndDelete", preventLeggerModification);
legerSchema.pre("findOneAndReplace", preventLeggerModification);

const legerModel: Model<ILedgerDocument> = mongoose.model<ILedgerDocument>(
  "leger",
  legerSchema
);

export default legerModel;
