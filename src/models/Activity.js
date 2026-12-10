const crypto = require("crypto");
const mongoose = require("mongoose");

const activityTaskSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    needed: { type: Number, required: true, min: 1, default: 1 },
    requiredSkills: [{ type: String, trim: true }],
    preferredSkills: [{ type: String, trim: true }]
  },
  { _id: true }
);

const announcementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    recipientCount: { type: Number, default: 0 },
    sentAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const activitySchema = new mongoose.Schema(
  {
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    coverImage: { type: String, default: "" },
    category: {
      type: String,
      enum: ["Môi trường", "Cứu trợ khẩn cấp", "Giáo dục", "Y tế cộng đồng", "An sinh xã hội"],
      default: "An sinh xã hội"
    },
    location: { type: String, required: true, trim: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date },
    timeRange: { type: String, trim: true, default: "" },
    totalNeeded: { type: Number, required: true, min: 1, default: 10 },
    status: {
      type: String,
      enum: ["open", "closed", "completed"],
      default: "open"
    },
    tasks: [activityTaskSchema],
    attendanceToken: {
      type: String,
      default: () => crypto.randomBytes(12).toString("hex")
    },
    attendanceSessionCode: { type: String, trim: true, default: "" },
    attendanceSessionSentAt: { type: Date, default: null },
    attendanceSessionExpiresAt: { type: Date, default: null },
    announcements: [announcementSchema]
  },
  { timestamps: true }
);

module.exports = mongoose.model("Activity", activitySchema);
