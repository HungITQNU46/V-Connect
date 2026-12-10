const mongoose = require("mongoose");

const registrationSchema = new mongoose.Schema(
  {
    activity: { type: mongoose.Schema.Types.ObjectId, ref: "Activity", required: true, index: true },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    volunteer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    applicantName: { type: String, required: true, trim: true },
    applicantEmail: { type: String, trim: true, lowercase: true, default: "" },
    applicantPhone: { type: String, trim: true, default: "" },
    skills: [{ type: String, trim: true }],
    availability: [{ type: String, trim: true }],
    taskId: { type: mongoose.Schema.Types.ObjectId, default: null },
    taskName: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled", "completed"],
      default: "pending"
    },
    note: { type: String, trim: true, default: "" },
    reviewNote: { type: String, trim: true, default: "" },
    checkedInAt: { type: Date, default: null },
    checkedOutAt: { type: Date, default: null },
    attendanceMode: {
      type: String,
      enum: ["none", "qr", "manual"],
      default: "none"
    },
    verifiedHours: { type: Number, min: 0, default: 0 },
    rating: { type: Number, min: 1, max: 5, default: null },
    evaluationNote: { type: String, trim: true, default: "" },
    certificateCode: { type: String, trim: true, default: "" },
    certificateIssuedAt: { type: Date, default: null },
    badge: { type: String, trim: true, default: "" }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Registration", registrationSchema);
