const mongoose = require("mongoose");

const contributionItemDetailSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    quantity: { type: Number, min: 1, default: 1 },
    unit: { type: String, trim: true, default: "phần" },
    condition: { type: String, trim: true, default: "Mới 100%" }
  },
  { _id: false }
);

const contributionSchema = new mongoose.Schema(
  {
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: "SupportCampaign", required: true, index: true },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    donorName: { type: String, required: true, trim: true },
    donorContact: { type: String, trim: true, default: "" },
    kind: {
      type: String,
      enum: ["money", "items"],
      required: true
    },
    transactionCode: { type: String, trim: true, default: "" },
    paymentCode: { type: String, trim: true, uppercase: true, default: "", index: true },
    bankTransactionId: { type: String, trim: true, default: "" },
    reconcileSource: {
      type: String,
      enum: ["manual", "webhook", "vnpay", "payos", "statement", "bulk"],
      default: "manual"
    },
    amount: { type: Number, min: 0, default: 0 },
    bankName: { type: String, trim: true, default: "" },
    bankCode: { type: String, trim: true, default: "" },
    accountNumber: { type: String, trim: true, default: "" },
    accountName: { type: String, trim: true, default: "" },
    proofImage: { type: String, default: "" },
    proofImages: [{ type: String }],
    itemCategory: { type: String, trim: true, default: "" },
    itemName: { type: String, trim: true, default: "" },
    itemQuantity: { type: Number, min: 0, default: 0 },
    itemUnit: { type: String, trim: true, default: "" },
    itemCondition: { type: String, trim: true, default: "" },
    itemsList: [contributionItemDetailSchema],
    deliveryMethod: { type: String, trim: true, default: "" },
    deliveryStatus: {
      type: String,
      enum: ["pending", "in_transit", "received", "rejected"],
      default: "pending"
    },
    appointmentTime: { type: String, trim: true, default: "" },
    deliveryAddress: { type: String, trim: true, default: "" },
    note: { type: String, trim: true, default: "" },
    organizerNote: { type: String, trim: true, default: "" },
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
