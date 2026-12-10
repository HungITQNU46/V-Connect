const mongoose = require("mongoose");

const certificateSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    application: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ActivityApplication",
      required: true,
      unique: true
    },
    volunteer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    activity: { type: mongoose.Schema.Types.ObjectId, ref: "VolunteerActivity", required: true },
    verifiedHours: { type: Number, required: true, min: 0.5, max: 720 },
    verifiedSkills: [{ type: String, trim: true, maxlength: 80 }],
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    issuedAt: { type: Date, default: Date.now }
  },
  { timestamps: true }
);

certificateSchema.index({ volunteer: 1, issuedAt: -1 });

module.exports = mongoose.model("Certificate", certificateSchema);
