const mongoose = require("mongoose");

const assignedTaskSchema = new mongoose.Schema(
  {
    taskId: { type: mongoose.Schema.Types.ObjectId, required: true },
    status: {
      type: String,
      enum: ["assigned", "in_progress", "completed"],
      default: "assigned"
    }
  },
  { _id: false }
);

const applicationSchema = new mongoose.Schema(
  {
    activity: { type: mongoose.Schema.Types.ObjectId, ref: "VolunteerActivity", required: true },
    volunteer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled", "completed"],
      default: "pending",
      index: true
    },
    assignedTasks: [assignedTaskSchema],
    reviewNote: { type: String, trim: true, maxlength: 1000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date
  },
  { timestamps: true }
);

applicationSchema.index({ activity: 1, volunteer: 1 }, { unique: true });
applicationSchema.index({ volunteer: 1, status: 1, createdAt: -1 });

module.exports = mongoose.model("ActivityApplication", applicationSchema);
