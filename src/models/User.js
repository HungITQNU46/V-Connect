const mongoose = require("mongoose");

const volunteerProfileSchema = new mongoose.Schema(
  {
    region: { type: String, trim: true, maxlength: 120 },
    skills: [{ type: String, trim: true, maxlength: 80 }],
    interests: [{ type: String, trim: true, maxlength: 80 }],
    availability: [{ type: String, trim: true, maxlength: 80 }],
    availableRegions: [{ type: String, trim: true, maxlength: 120 }],
    verifiedSkills: [{ type: String, trim: true, maxlength: 80 }]
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ["volunteer", "organizer", "admin"],
      default: "volunteer"
    },
    organizationName: { type: String, trim: true },
    phone: { type: String, trim: true },
    avatar: String,
    bio: String,
    volunteerProfile: { type: volunteerProfileSchema, default: () => ({}) }
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
