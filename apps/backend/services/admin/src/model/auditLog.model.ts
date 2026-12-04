import mongoose, { Model } from "mongoose";
import { IAuditLogDocument } from "../types/admin.types.js";

const auditLogSchema = new mongoose.Schema<IAuditLogDocument>(
  {
    event: { type: String, required: true, index: true },
    actorId: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    targetId: { type: String, index: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    source: { type: String, enum: ["rabbitmq", "http"], default: "rabbitmq" },
  },
  { timestamps: true }
);

const auditLogModel: Model<IAuditLogDocument> = mongoose.model<IAuditLogDocument>(
  "AuditLog",
  auditLogSchema
);

export default auditLogModel;
