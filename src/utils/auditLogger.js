const AuditLog = require("../models/AuditLog");

async function recordAudit({ actor, action, targetType = "", targetId = "", targetLabel = "", details = "" }) {
  try {
    await AuditLog.create({
      actor: actor?._id || null,
      actorName: actor?.organizationName || actor?.name || "Hệ thống",
      actorRole: actor?.role || "system",
      action,
      targetType,
      targetId: targetId ? String(targetId) : "",
      targetLabel: String(targetLabel || "").slice(0, 200),
      details: String(details || "").slice(0, 600)
    });
  } catch {
    // Non-blocking audit logging
  }
}

module.exports = { recordAudit };
