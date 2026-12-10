const mongoose = require("mongoose");

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    actorName: { type: String, trim: true, default: "Hệ thống" },
    actorRole: { type: String, trim: true, default: "system" },
    action: { type: String, required: true, trim: true, index: true },
    targetType: { type: String, trim: true, default: "" },
    targetId: { type: String, trim: true, default: "" },
    targetLabel: { type: String, trim: true, default: "" },
    details: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model("AuditLog", auditLogSchema);
