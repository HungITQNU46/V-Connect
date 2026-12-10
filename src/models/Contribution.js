const mongoose = require("mongoose");

const contributionSchema = new mongoose.Schema(
  {
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: "SupportCampaign", required: true, index: true },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    donorName: { type: String, required: true, trim: true },
    donorContact: { type: String, trim: true, default: "" },
    kind: {
      type: String,
      enum: ["money", "items"],
      required: true
    },
    amount: { type: Number, min: 0, default: 0 },
    itemName: { type: String, trim: true, default: "" },
    itemQuantity: { type: Number, min: 0, default: 0 },
    itemUnit: { type: String, trim: true, default: "" },
    deliveryMethod: { type: String, trim: true, default: "" },
    note: { type: String, trim: true, default: "" },
    status: {
      type: String,
      enum: ["pending", "confirmed", "rejected", "cancelled"],
      default: "pending"
    },
    receiptCode: { type: String, trim: true, default: "" },
    confirmedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

module.exports = mongoose.model("Contribution", contributionSchema);
