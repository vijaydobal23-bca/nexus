import mongoose, { Model } from "mongoose";
import { IAuditLogDocument } from "../types/admin.types.js";

const auditLogSchema = new mongoose.Schema<IAuditLogDocument>(
  {
    event: { type: String, required: true, index: true },
    eventId: { type: String },
    eventVersion: { type: Number },
    producer: { type: String },
    correlationId: { type: String, index: true },
    occurredAt: { type: Date },
    actorId: { type: String, required: true, index: true },
    actorRole: { type: String, required: true },
    targetId: { type: String, index: true },
    payload: { type: mongoose.Schema.Types.Mixed, default: {} },
    source: { type: String, enum: ["rabbitmq", "http"], default: "rabbitmq" },
  },
  { timestamps: true }
);

// One row per event. Sparse: rows written before Phase B have no eventId.
auditLogSchema.index({ eventId: 1 }, { unique: true, sparse: true });
auditLogSchema.index({ createdAt: -1 });

const auditLogModel: Model<IAuditLogDocument> = mongoose.model<IAuditLogDocument>(
  "AuditLog",
  auditLogSchema
);

export default auditLogModel;
