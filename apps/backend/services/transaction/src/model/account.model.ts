import mongoose, { ClientSession, Document, Model, Types } from "mongoose";

export interface IAccountDocument extends Document {
  user: Types.ObjectId;
  picture: string;
  assignedAccountNumber?: string;
  accountType: "SAVINGS" | "CURRENT";
  branch: string;
  ifscCode: string;
  status: "PENDING" | "ACTIVE" | "FROZEN" | "CLOSED" | "REJECTED";
  systemAccount: boolean;
  approvedBy?: Types.ObjectId;
  approvedAt?: Date;
  rejectionReason?: string;
  currency: string;
  getBalance(session?: ClientSession | null): Promise<number>;
}

export interface IAccountModel extends Model<IAccountDocument> {
  findNonSystemByIdentifier(identifier: string): Promise<IAccountDocument | null>;
}

const accountSchema = new mongoose.Schema<IAccountDocument, IAccountModel>(
  {
    user: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    picture: { type: String, required: true },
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
    branch: { type: String, default: "Main Branch", trim: true },
    ifscCode: { type: String, default: "NXBK0000101", trim: true },
    status: {
      type: String,
      enum: ["PENDING", "ACTIVE", "FROZEN", "CLOSED", "REJECTED"],
      default: "PENDING",
    },
    systemAccount: { type: Boolean, default: false, index: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId },
    approvedAt: { type: Date },
    rejectionReason: { type: String, trim: true },
    currency: { type: String, required: true, default: "INR" },
  },
  { timestamps: true }
);

accountSchema.methods.getBalance = async function (
  session: ClientSession | null = null
): Promise<number> {
  const pipeline = [
    { $match: { account: this._id } },
    {
      $group: {
        _id: null,
        totalDebit: {
          $sum: { $cond: [{ $eq: ["$type", "DEBIT"] }, "$amount", 0] },
        },
        totalCredit: {
          $sum: { $cond: [{ $eq: ["$type", "CREDIT"] }, "$amount", 0] },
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

  if (balanceData.length === 0) return 0;

  return (
    Math.round((balanceData[0].totalCredit - balanceData[0].totalDebit) * 100) /
    100
  );
};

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
