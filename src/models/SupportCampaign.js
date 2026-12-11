const mongoose = require("mongoose");

const neededItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    targetQty: { type: Number, required: true, min: 1, default: 1 },
    receivedQty: { type: Number, min: 0, default: 0 },
    unit: { type: String, required: true, trim: true, default: "phần" }
  },
  { _id: true }
);

const disbursementSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    amount: { type: Number, min: 0, default: 0 },
    itemSummary: { type: String, trim: true, default: "" },
    note: { type: String, trim: true, default: "" },
    evidenceImage: { type: String, default: "" },
    disbursedAt: { type: Date, default: Date.now }
  },
  { _id: true, timestamps: true }
);

const supportCampaignSchema = new mongoose.Schema(
  {
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    coverImage: { type: String, default: "" },
    description: { type: String, trim: true, default: "" },
    situation: { type: String, trim: true, default: "" },
    supportType: {
      type: String,
      enum: ["both", "money", "items"],
      default: "both"
    },
    targetAmount: { type: Number, min: 0, default: 0 },
    raisedAmount: { type: Number, min: 0, default: 0 },
    deadline: { type: Date, required: true },
    status: {
      type: String,
      enum: ["active", "ended"],
      default: "active"
    },
    bankBin: { type: String, trim: true, default: "" },
    bankCode: { type: String, trim: true, default: "" },
    bankName: { type: String, trim: true, default: "" },
    accountName: { type: String, trim: true, default: "" },
    accountNumber: { type: String, trim: true, default: "" },
    receiveAddress: { type: String, trim: true, default: "" },
    neededItems: [neededItemSchema],
    disbursements: [disbursementSchema]
  },
  { timestamps: true }
);

module.exports = mongoose.model("SupportCampaign", supportCampaignSchema);
