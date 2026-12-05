import mongoose, { Schema, Model } from "mongoose";
import bcrypt from "bcrypt";
import { IUserDocument, UserRole, UserStatus } from "../types/user.types.js";

const userSchema = new Schema<IUserDocument>(
  {
    email: {
      type: String,
      required: [true, "Please provide an email"],
      trim: true,
      lowercase: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, "Please provide a valid email"],
      unique: true,
    },
    name: {
      type: String,
      required: [true, "Please provide a name"],
      trim: true,
    },
    password: {
      type: String,
      required: [true, "Please provide a password"],
      minlength: [6, "Password must be at least 6 characters long"],
      select: false,
    },
    role: {
      type: String,
      enum: Object.values(UserRole),
      default: UserRole.USER,
    },
    status: {
      type: String,
      enum: Object.values(UserStatus),
      default: UserStatus.ACTIVE,
      index: true,
    },
    disabledAt: { type: Date },
    disabledBy: { type: String },
    createdBy: { type: String },
    refreshToken: { type: String, select: false },
  },
  { timestamps: true }
);

// Admin lists: staff by role + status, users by role, both newest first and paged.
userSchema.index({ role: 1, status: 1, createdAt: -1 });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ createdAt: -1 });

userSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (
  candidatePassword: string
): Promise<boolean> {
  return bcrypt.compare(candidatePassword, this.password);
};

userSchema.set("toJSON", {
  transform: (_doc, ret: any) => {
    delete ret.password;
    delete ret.refreshToken;
    return ret;
  },
});

const userModel: Model<IUserDocument> = mongoose.model<IUserDocument>("User", userSchema);
export default userModel;