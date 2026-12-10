const mongoose = require("mongoose");

const transparencyEntrySchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ["statement", "disbursement", "update"],
      required: true
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000 },
    amount: { type: Number, min: 0 },
    documentUrl: { type: String, trim: true, maxlength: 1000 },
    createdAt: { type: Date, default: Date.now }
  },
  { _id: true }
);

const paymentDetailsSchema = new mongoose.Schema(
  {
    bankName: { type: String, trim: true, maxlength: 120 },
    bankCode: { type: String, trim: true, maxlength: 30 },
    accountName: { type: String, trim: true, maxlength: 120 },
    accountNumber: { type: String, trim: true, maxlength: 40 }
  },
  { _id: false }
);

const campaignSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, required: true, trim: true, maxlength: 3000 },
    situation: { type: String, trim: true, maxlength: 5000 },
    category: { type: String, trim: true, maxlength: 100 },
    location: { type: String, trim: true, maxlength: 200 },
    receivingAddress: { type: String, trim: true, maxlength: 500 },
    targetAmount: {
      type: Number,
      required: true,
      min: 1,
      max: 1000000000000,
      validate: { validator: Number.isInteger, message: "Mục tiêu gây quỹ phải là số nguyên." }
    },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: {
      type: String,
      enum: ["draft", "open", "closed", "completed"],
      default: "draft",
      index: true
    },
    startsAt: Date,
    endsAt: Date,
    paymentDetails: { type: paymentDetailsSchema, default: () => ({}) },
    transparency: [transparencyEntrySchema]
  },
  { timestamps: true }
);

campaignSchema.pre("validate", function validateCampaignDates(next) {
  if (this.startsAt && this.endsAt && this.endsAt < this.startsAt) {
    this.invalidate("endsAt", "Ngày kết thúc chiến dịch phải sau ngày bắt đầu.");
  }
  next();
});

campaignSchema.index({ status: 1, category: 1, location: 1, createdAt: -1 });

module.exports = mongoose.model("Campaign", campaignSchema);
