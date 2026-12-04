const mongoose = require("mongoose");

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
    bio: String
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", userSchema);
