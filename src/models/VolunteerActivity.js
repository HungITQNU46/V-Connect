
const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000 },
    requiredSkills: [{ type: String, trim: true, maxlength: 80 }]
  },
  { timestamps: false }
);

const activitySchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 5000 },
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    location: { type: String, trim: true, maxlength: 200 },
    category: { type: String, trim: true, maxlength: 100 },

    // Các trường dữ liệu Organizer đang sử dụng
    startDate: Date,
    endDate: Date,
    timeRange: String,
    totalNeeded: Number,
    coverImage: String,
    attendanceToken: String,
    announcements: [mongoose.Schema.Types.Mixed],

    // Giữ tương thích với dữ liệu cũ của Volunteer
    startsAt: Date,
    endsAt: Date,
    registrationOpensAt: Date,
    registrationClosesAt: Date,
    capacity: Number,
    approvedCount: { type: Number, default: 0, min: 0 },

    requiredSkills: [{ type: String, trim: true, maxlength: 80 }],
    tasks: [taskSchema],

    status: {
      type: String,
      enum: ["draft", "open", "closed", "cancelled", "completed"],
      default: "draft",
      index: true
    }
  },
  { timestamps: true }
);

activitySchema.index({ status: 1, location: 1, category: 1, startDate: 1 });

// Quan trọng: chỉ định rõ collection Organizer đang sử dụng.
module.exports = mongoose.model(
  "VolunteerActivity",
  activitySchema,
  "activities"
);
