const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    activity: { type: mongoose.Schema.Types.ObjectId, ref: "Activity", default: null },
    type: { type: String, required: true, trim: true, default: "general" },
    title: { type: String, trim: true, default: "" },
    message: { type: String, required: true, trim: true },
    attendanceCode: { type: String, trim: true, default: "" },
    expiresAt: { type: Date, default: null },
    isRead: { type: Boolean, default: false }
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

module.exports = mongoose.model("Notification", notificationSchema);
