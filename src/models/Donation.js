const mongoose = require("mongoose");

const donationSchema = new mongoose.Schema(
  {
    campaign: { type: mongoose.Schema.Types.ObjectId, ref: "Campaign", required: true },
    donor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    kind: { type: String, enum: ["money", "in_kind"], required: true },
    amount: { type: Number, min: 1 },
    itemDescription: { type: String, trim: true, maxlength: 1000 },
    quantity: { type: Number, min: 1, max: 100000 },
    status: {
      type: String,
      enum: ["pending", "confirmed", "rejected", "cancelled"],
      default: "pending",
      index: true
    },
    donorName: { type: String, required: true, trim: true, maxlength: 80 },
    receiptCode: { type: String, unique: true, sparse: true },
    reviewNote: { type: String, trim: true, maxlength: 1000 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reviewedAt: Date
  },
  { timestamps: true }
);

donationSchema.pre("validate", function validateDonation(next) {
  if (this.kind === "money" && (!Number.isInteger(this.amount) || this.amount < 10000)) {
    this.invalidate("amount", "Khoản ủng hộ tài chính phải là số nguyên từ 10.000 VNĐ.");
  }
  if (this.kind === "in_kind" && !this.itemDescription) {
    this.invalidate("itemDescription", "Mô tả hiện vật là bắt buộc.");
  }
  if (this.quantity !== undefined && !Number.isInteger(this.quantity)) {
    this.invalidate("quantity", "Số lượng hiện vật phải là số nguyên.");
  }
  next();
});

donationSchema.index({ donor: 1, createdAt: -1 });
donationSchema.index({ campaign: 1, status: 1, kind: 1 });

module.exports = mongoose.model("Donation", donationSchema);
