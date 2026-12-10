const mongoose = require("mongoose");

const KYC_MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB / tệp
const KYC_ALLOWED_MIMES = ["application/pdf", "image/jpeg", "image/png"];

const KYC_TYPES = {
  legal_entity: {
    code: "legal_entity",
    shortLabel: "Tổ chức có tư cách pháp nhân",
    title: "Cơ quan nhà nước / Tổ chức xã hội / Quỹ có tư cách pháp nhân",
    subtitle: "Dành cho cơ quan, hội, quỹ thiện nguyện hoặc tổ chức xã hội có giấy phép hoạt động chính thức.",
    icon: "landmark",
    requiresSocialLink: false,
    requiresCommitment: false,
    documents: [
      {
        slot: "establishment_decision",
        label: "Quyết định thành lập hoặc Giấy phép hoạt động",
        hint: "Bản scan/ảnh chụp rõ nét có đầy đủ thông tin pháp nhân (PDF, JPG, PNG · tối đa 5MB)."
      },
      {
        slot: "representative_appointment",
        label: "Giấy giới thiệu / Quyết định bổ nhiệm người đại diện có dấu đỏ",
        hint: "Văn bản chứng minh người đại diện hợp pháp có đóng dấu đỏ của tổ chức (PDF, JPG, PNG · tối đa 5MB)."
      }
    ]
  },
  school_club: {
    code: "school_club",
    shortLabel: "CLB / Đội / Nhóm trực thuộc",
    title: "CLB / Đội / Nhóm trực thuộc Trường học hoặc Đoàn thể",
    subtitle: "Dành cho câu lạc bộ, đội tình nguyện sinh viên trực thuộc nhà trường, Đoàn thanh niên hoặc Hội sinh viên.",
    icon: "graduation-cap",
    requiresSocialLink: false,
    requiresCommitment: false,
    documents: [
      {
        slot: "club_decision",
        label: "Quyết định thành lập CLB có dấu xác nhận của đơn vị chủ quản",
        hint: "Giấy xác nhận hoặc quyết định thành lập có dấu của trường/Đoàn/Hội (PDF, JPG, PNG · tối đa 5MB)."
      },
      {
        slot: "representative_card",
        label: "Thẻ sinh viên/cán bộ hoặc Quyết định công nhận Ban chủ nhiệm của người đại diện",
        hint: "Ảnh chụp rõ mặt thẻ hoặc quyết định phân công Ban chủ nhiệm (PDF, JPG, PNG · tối đa 5MB)."
      }
    ]
  },
  community_group: {
    code: "community_group",
    shortLabel: "Nhóm tình nguyện cộng đồng",
    title: "Nhóm tình nguyện tự phát / Cộng đồng",
    subtitle: "Dành cho nhóm thiện nguyện cộng đồng, nhóm tự phát do trưởng nhóm trực tiếp đứng ra chịu trách nhiệm.",
    icon: "users-round",
    requiresSocialLink: true,
    requiresCommitment: true,
    documents: [
      {
        slot: "cccd_front",
        label: "Ảnh CCCD mặt trước của trưởng nhóm",
        hint: "Chụp rõ 4 góc, không bị lóa sáng hay che mờ thông tin (JPG, PNG, PDF · tối đa 5MB)."
      },
      {
        slot: "cccd_back",
        label: "Ảnh CCCD mặt sau của trưởng nhóm",
        hint: "Chụp rõ mã QR, ngày cấp và nơi cấp (JPG, PNG, PDF · tối đa 5MB)."
      },
      {
        slot: "cccd_selfie",
        label: "Ảnh chân dung cầm CCCD của trưởng nhóm",
        hint: "Khuôn mặt và mặt trước CCCD đều rõ nét để đối chiếu chính chủ (JPG, PNG, PDF · tối đa 5MB)."
      }
    ]
  }
};

const kycDocumentSchema = new mongoose.Schema(
  {
    slot: { type: String, required: true, trim: true },
    label: { type: String, required: true, trim: true },
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true, enum: KYC_ALLOWED_MIMES },
    sizeBytes: { type: Number, required: true, min: 1, max: KYC_MAX_FILE_BYTES },
    dataUrl: { type: String, required: true }
  },
  { _id: false }
);

const organizationKycSchema = new mongoose.Schema(
  {
    organizer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true
    },
    organizationType: {
      type: String,
      enum: Object.keys(KYC_TYPES),
      required: true
    },
    documents: {
      type: [kycDocumentSchema],
      default: []
    },
    socialLink: { type: String, trim: true, maxlength: 400, default: "" },
    nonProfitCommitted: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending",
      index: true
    },
    rejectionReason: { type: String, trim: true, maxlength: 800, default: "" },
    submittedAt: { type: Date, default: Date.now },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

const OrganizationKyc = mongoose.model("OrganizationKyc", organizationKycSchema);
OrganizationKyc.KYC_TYPES = KYC_TYPES;
OrganizationKyc.KYC_MAX_FILE_BYTES = KYC_MAX_FILE_BYTES;
OrganizationKyc.KYC_ALLOWED_MIMES = KYC_ALLOWED_MIMES;

module.exports = OrganizationKyc;
