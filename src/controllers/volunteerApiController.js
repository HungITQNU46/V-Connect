const crypto = require("crypto");
const mongoose = require("mongoose");
const QRCode = require("qrcode");

const Activity = require("../models/Activity");
const Contribution = require("../models/Contribution");
const Notification = require("../models/Notification");
const Registration = require("../models/Registration");
const SupportCampaign = require("../models/SupportCampaign");
const User = require("../models/User");
const authService = require("../services/authService");
const jwt = require("../utils/jwt");
const paths = require("../utils/routePaths");
const vietqr = require("../utils/vietqr");
const paymentGateway = require("../utils/paymentGateway");
const { verifyQrTotpToken } = require("../utils/attendanceTotp");
const { recordAudit } = require("../utils/auditLogger");
const { formatDisplayName } = require("../utils/dashboardView");
const HttpError = require("../utils/httpError");

const {
  requireObject,
  optionalText,
  requiredText,
  stringArray,
  positiveInteger,
  escapeHtml
} = require("../utils/volunteerValidation");

const PROFILE_FIELDS = "name email role phone avatar bio region skills availability volunteerProfile";
const PAGE_SIZE = 50;

// =========================
// HÀM HỖ TRỢ
// =========================

function objectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw new HttpError(404, `${label} không tồn tại.`);
  }
  return value;
}

function pageOptions(query) {
  const page = Math.min(10000, Math.max(1, Number.parseInt(query.page, 10) || 1));
  return {
    page,
    limit: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function setSessionCookie(res, token) {
  jwt.setSessionCookie(res, token, "volunteer");
}

function startOfToday() {
  const now = new Date();
  const vnNow = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return new Date(Date.UTC(vnNow.getUTCFullYear(), vnNow.getUTCMonth(), vnNow.getUTCDate()) - 7 * 60 * 60 * 1000);
}

function safeUser(user) {
  const vp = user.volunteerProfile || {};
  const skills = [...new Set([...(vp.skills || []), ...(user.skills || [])].filter(Boolean))];
  const availability = [...new Set([...(vp.availability || []), ...(user.availability || [])].filter(Boolean))];
  const region = vp.region || user.region || "";

  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    avatar: user.avatar || "",
    bio: user.bio || "",
    volunteerProfile: {
      region,
      skills,
      interests: Array.isArray(vp.interests) ? vp.interests : [],
      availability,
      availableRegions: Array.isArray(vp.availableRegions) ? vp.availableRegions : [],
      verifiedSkills: Array.isArray(vp.verifiedSkills) ? vp.verifiedSkills : []
    }
  };
}

function normalizeActivity(raw, approvedCount = 0, taskFilledMap = new Map()) {
  const data = typeof raw.toObject === "function" ? raw.toObject() : raw;
  const actId = String(data._id);
  const skillSet = new Set(Array.isArray(data.requiredSkills) ? data.requiredSkills : []);
  const tasks = (data.tasks || []).map((t) => {
    const reqSkills = Array.isArray(t.requiredSkills) ? t.requiredSkills : [];
    const prefSkills = Array.isArray(t.preferredSkills) ? t.preferredSkills : [];
    reqSkills.forEach((s) => skillSet.add(s));
    prefSkills.forEach((s) => skillSet.add(s));
    const title = t.name || t.title || "Nhiệm vụ chung";
    const needed = Number(t.needed) || 1;
    const filled = taskFilledMap.get(`${actId}:${String(t._id)}`) || 0;
    return {
      _id: t._id,
      name: title,
      title,
      needed,
      filled,
      requiredSkills: reqSkills,
      preferredSkills: prefSkills,
      description: reqSkills.length
        ? `Cần ${needed} người (${filled}/${needed}) · Kỹ năng: ${reqSkills.join(", ")}`
        : `Cần ${needed} người (${filled}/${needed})`
    };
  });

  const { attendanceToken, attendanceSessionCode, attendanceSessionSentAt, attendanceSessionExpiresAt, ...publicData } = data;
  const activeSessionExpiry =
    attendanceSessionCode &&
    attendanceSessionExpiresAt &&
    new Date(attendanceSessionExpiresAt).getTime() > Date.now()
      ? attendanceSessionExpiresAt
      : null;

  return {
    ...publicData,
    startsAt: data.startDate || data.startsAt || null,
    endsAt: data.endDate || data.endsAt || data.startDate || null,
    capacity: Number(data.totalNeeded ?? data.capacity) || 0,
    approvedCount: Number(approvedCount) || 0,
    attendanceSessionExpiresAt: activeSessionExpiry,
    requiredSkills: [...skillSet],
    tasks
  };
}

function normalizeRegistration(reg, taskFilledMap = new Map(), approvedMap = new Map()) {
  const data = typeof reg.toObject === "function" ? reg.toObject() : reg;
  const act = data.activity && typeof data.activity === "object" && data.activity._id
    ? normalizeActivity(
        data.activity,
        approvedMap.get(String(data.activity._id)) || 0,
        taskFilledMap
      )
    : data.activity;

  const assignedTasks = data.taskId
    ? [{
        taskId: data.taskId,
        taskName: data.taskName || "Nhiệm vụ chung",
        status: data.status === "completed" ? "completed" : "assigned"
      }]
    : [];

  return {
    _id: data._id,
    activity: act,
    volunteer: data.volunteer,
    status: data.status,
    taskId: data.taskId || null,
    taskName: data.taskName || "Nhiệm vụ chung",
    assignedTasks,
    reviewNote: data.evaluationNote || data.reviewNote || data.note || "",
    checkedInAt: data.checkedInAt || null,
    checkedOutAt: data.checkedOutAt || null,
    attendanceMode: data.attendanceMode || "none",
    verifiedHours: Number(data.verifiedHours) || 0,
    rating: data.rating || null,
    badge: data.badge || "",
    certificateCode: data.certificateCode || "",
    certificateIssuedAt: data.certificateIssuedAt || null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt
  };
}

function normalizeCampaign(camp) {
  const data = typeof camp.toObject === "function" ? camp.toObject() : camp;
  const disbursements = Array.isArray(data.disbursements) ? data.disbursements : [];
  const disbursedAmount = disbursements.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
  const transparency = disbursements.map((d) => ({
    _id: d._id,
    type: "disbursement",
    title: d.title,
    description: [d.itemSummary ? `Hiện vật: ${d.itemSummary}` : "", d.note || ""].filter(Boolean).join(" · "),
    amount: Number(d.amount) || 0,
    itemSummary: d.itemSummary || "",
    evidenceImage: d.evidenceImage || "",
    createdAt: d.disbursedAt || d.createdAt
  }));

  const organizerHasSepay = Boolean(data.organizer && data.organizer.sepayConnectedAt);

  return {
    _id: data._id,
    title: data.title,
    coverImage: data.coverImage || "",
    description: data.description || "",
    situation: data.situation || data.description || "",
    supportType: data.supportType || "both",
    targetAmount: Number(data.targetAmount) || 0,
    raisedAmount: Number(data.raisedAmount) || 0,
    disbursedAmount,
    deadline: data.deadline || null,
    endsAt: data.deadline || null,
    status: data.status === "active" ? "open" : "closed",
    rawStatus: data.status,
    organizer: data.organizer,
    organizerHasSepay,
    bankBin: data.bankBin || "",
    bankCode: data.bankCode || "",
    bankName: data.bankName || "",
    accountName: data.accountName || "",
    accountNumber: data.accountNumber || "",
    transferNote: vietqr.defaultTransferNote(data._id),
    hasBankQr: Boolean(vietqr.buildVietQrPayload({ bankBin: data.bankBin, bankName: data.bankName, accountNumber: data.accountNumber })),
    receiveAddress: data.receiveAddress || "",
    receivingAddress: data.receiveAddress || "",
    paymentDetails: {
      bankBin: data.bankBin || "",
      bankCode: data.bankCode || "",
      bankName: data.bankName || "",
      accountName: data.accountName || "",
      accountNumber: data.accountNumber || ""
    },
    qrUrl: paths.publicApi.supportQr(data._id),
    neededItems: (data.neededItems || []).map((it) => ({
      _id: it._id,
      name: it.name,
      targetQty: Number(it.targetQty) || 1,
      receivedQty: Number(it.receivedQty) || 0,
      unit: it.unit || "phần"
    })),
    transparency,
    createdAt: data.createdAt
  };
}

function normalizeDonation(contrib) {
  const data = typeof contrib.toObject === "function" ? contrib.toObject() : contrib;
  const isMoney = data.kind === "money";
  const camp = data.campaign && typeof data.campaign === "object" ? data.campaign : null;
  const org = data.organizer && typeof data.organizer === "object" ? data.organizer : null;

  const fallbackTxCode = `${isMoney ? "VC-TX" : "VC-HV"}-${String(data._id || "").slice(-6).toUpperCase()}`;
  const bankName = data.bankName || camp?.bankName || "";
  const bankCode = data.bankCode || camp?.bankCode || "";
  const accountNumber = data.accountNumber || camp?.accountNumber || "";
  const accountName = data.accountName || camp?.accountName || "";

  let deliveryStatus = data.deliveryStatus || "pending";
  if (data.status === "confirmed") deliveryStatus = "received";
  else if (data.status === "rejected" || data.status === "cancelled") deliveryStatus = "rejected";

  const itemsList = !isMoney
    ? (Array.isArray(data.itemsList) && data.itemsList.length
        ? data.itemsList.map((it) => ({
            name: it.name || "",
            quantity: Number(it.quantity) || 1,
            unit: it.unit || "phần",
            condition: it.condition || data.itemCondition || "Mới 100%"
          }))
        : [
            {
              name: data.itemName || "Hiện vật tiếp sức",
              quantity: Number(data.itemQuantity) || 1,
              unit: data.itemUnit || "phần",
              condition: data.itemCondition || "Mới 100%"
            }
          ])
    : [];

  return {
    _id: data._id,
    transactionCode: data.transactionCode || fallbackTxCode,
    paymentCode: isMoney ? (data.paymentCode || `VCON${String(data._id || "").slice(-6).toUpperCase()}`) : "",
    reconcileSource: data.reconcileSource || "manual",
    bankTransactionId: data.bankTransactionId || "",
    qrUrl: isMoney && camp
      ? `${paths.publicApi.supportQr(camp._id || camp)}?amount=${Number(data.amount) || 0}&note=${encodeURIComponent(data.paymentCode || `VCON${String(data._id || "").slice(-6).toUpperCase()}`)}`
      : "",
    campaign: camp
      ? {
          _id: camp._id || camp,
          title: camp.title || "Chiến dịch Tiếp sức",
          receivingAddress: camp.receiveAddress || "",
          status: camp.status || "active",
          bankName: camp.bankName || "",
          bankCode: camp.bankCode || "",
          accountNumber: camp.accountNumber || "",
          accountName: camp.accountName || ""
        }
      : null,
    organizerName: formatDisplayName(org?.organizationName || org?.name || ""),
    organizerHasSepay: Boolean(org && org.sepayConnectedAt),
    donor: data.donor,
    donorName: data.donorName,
    kind: isMoney ? "money" : "in_kind",
    amount: isMoney ? Number(data.amount) || 0 : undefined,
    bankName: isMoney ? bankName : "",
    bankCode: isMoney ? bankCode : "",
    accountNumber: isMoney ? accountNumber : "",
    accountName: isMoney ? accountName : "",
    proofImage: data.proofImage || (Array.isArray(data.proofImages) && data.proofImages[0]) || "",
    proofImages: Array.isArray(data.proofImages) && data.proofImages.length
      ? data.proofImages.filter(Boolean)
      : (data.proofImage ? [data.proofImage] : []),
    itemCategory: isMoney ? "" : data.itemCategory || "Hiện vật tiếp sức",
    itemDescription: isMoney ? undefined : [data.itemName, data.itemUnit ? `(${data.itemUnit})` : ""].filter(Boolean).join(" "),
    itemName: isMoney ? undefined : data.itemName || "",
    itemUnit: isMoney ? undefined : data.itemUnit || "phần",
    itemCondition: isMoney ? "" : data.itemCondition || "Mới 100%",
    itemsList,
    quantity: isMoney ? undefined : Number(data.itemQuantity) || 0,
    deliveryMethod: isMoney ? "Chuyển khoản ngân hàng" : data.deliveryMethod || "Gửi trực tiếp tại điểm tập kết",
    deliveryStatus: isMoney ? undefined : deliveryStatus,
    appointmentTime: isMoney ? "" : data.appointmentTime || "",
    deliveryAddress: isMoney ? "" : data.deliveryAddress || camp?.receiveAddress || "",
    note: data.note || "",
    organizerNote: data.organizerNote || "",
    status: data.status || "pending",
    receiptCode: data.receiptCode || "",
    reviewedAt: data.confirmedAt || null,
    createdAt: data.createdAt
  };
}

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function formatMoney(value) {
  return `${new Intl.NumberFormat("vi-VN").format(value || 0)} VNĐ`;
}

function downloadHtml(res, filename, title, content) {
  const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
    body { font-family: Arial, sans-serif; max-width: 800px; margin: 40px auto; padding: 30px; color: #222; line-height: 1.6; }
    h1 { text-align: center; color: #059669; margin-bottom: 6px; }
    .subtitle { text-align: center; color: #64748b; margin-bottom: 28px; }
    .content { border: 2px solid #d1fae5; padding: 28px; border-radius: 14px; background: #fcfffd; }
    .row { margin: 12px 0; }
    .label { font-weight: bold; color: #0f172a; }
    .qr-box { text-align: center; margin-top: 24px; padding-top: 18px; border-top: 1px dashed #cbd5e1; }
    .qr-box img { width: 150px; height: 150px; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px; background: #fff; }
    .footer { margin-top: 28px; text-align: center; color: #64748b; font-size: 13px; }
    @media print { body { margin: 0; padding: 20px; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="subtitle">V-CONNECT · Kết nối trái tim, lan tỏa điều tử tế</div>
  <div class="content">${content}</div>
  <div class="footer">Tài liệu điện tử được xác thực bởi hệ thống V-CONNECT.</div>
</body>
</html>`;

  return res.status(200).type("html").attachment(filename).send(html);
}

async function computeActivityCounts(activityIds) {
  const approvedMap = new Map();
  const taskFilledMap = new Map();
  if (!activityIds.length) return { approvedMap, taskFilledMap };

  const regs = await Registration.find({
    activity: { $in: activityIds },
    status: { $in: ["approved", "completed"] }
  }).select("activity taskId").lean();

  regs.forEach((r) => {
    const actId = String(r.activity);
    approvedMap.set(actId, (approvedMap.get(actId) || 0) + 1);
    if (r.taskId) {
      const tKey = `${actId}:${String(r.taskId)}`;
      taskFilledMap.set(tKey, (taskFilledMap.get(tKey) || 0) + 1);
    }
  });
  return { approvedMap, taskFilledMap };
}

function buildMilestoneBadges(completedCount, verifiedHours, confirmedDonations, awardedBadges) {
  const result = [];
  const seen = new Set();
  const pushBadge = (title, source = "milestone") => {
    const clean = String(title || "").trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    result.push({ title: clean, source });
  };

  awardedBadges.forEach((b) => pushBadge(b, "organizer"));
  if (completedCount >= 1) pushBadge("Khởi đầu tử tế");
  if (completedCount >= 3) pushBadge("Chiến sĩ nhiệt huyết");
  if (verifiedHours >= 10) pushBadge("10+ giờ cống hiến");
  if (verifiedHours >= 30) pushBadge("Đại sứ cộng đồng");
  if (confirmedDonations >= 1) pushBadge("Tấm lòng tiếp sức");
  return result;
}

// =========================
function parseAttendanceQrPayload(rawInput, expectedActivityId = "") {
  const raw = String(rawInput || "").trim();
  if (!raw) {
    throw new HttpError(400, "Vui lòng quét mã QR hoặc nhập mã phiên 10 ký tự từ ban tổ chức.");
  }

  let parsedActivityId = String(expectedActivityId || "").trim();
  let providedToken = raw;
  let isQrPayload = false;

  if (/^https?:\/\//i.test(raw) || raw.startsWith("/")) {
    isQrPayload = true;
    try {
      const urlObj = new URL(raw, "https://v-connect.local");
      const a = String(urlObj.searchParams.get("a") || urlObj.searchParams.get("activityId") || "").trim();
      const t = String(urlObj.searchParams.get("t") || urlObj.searchParams.get("token") || "").trim();
      if (!t) {
        throw new HttpError(400, "Mã QR không phải mã điểm danh hợp lệ của V-CONNECT.");
      }
      if (expectedActivityId && a && a !== String(expectedActivityId)) {
        throw new HttpError(400, "Mã QR này thuộc một hoạt động khác.");
      }
      if (a) parsedActivityId = a;
      providedToken = t;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "Mã QR điểm danh không hợp lệ.");
    }
  } else if (raw.startsWith("{")) {
    isQrPayload = true;
    try {
      const parsed = JSON.parse(raw);
      const a = String(parsed.activityId || "").trim();
      const t = String(parsed.token || "").trim();
      if (expectedActivityId && a && a !== String(expectedActivityId)) {
        throw new HttpError(400, "Mã QR này thuộc một hoạt động khác.");
      }
      if (a) parsedActivityId = a;
      providedToken = t;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      throw new HttpError(400, "Mã QR điểm danh không hợp lệ.");
    }
  }

  return { activityId: parsedActivityId, token: providedToken, isQrPayload };
}

async function performVolunteerAttendanceCheck({ volunteerId, activityId, rawCode, requestedAction }) {
  const {
    activityId: resolvedActivityId,
    token: providedToken,
    isQrPayload
  } = parseAttendanceQrPayload(rawCode, activityId);

  if (!resolvedActivityId || !mongoose.Types.ObjectId.isValid(resolvedActivityId)) {
    throw new HttpError(400, "Không xác định được hoạt động từ mã QR. Vui lòng quét trực tiếp mã QR của ban tổ chức.");
  }

  const activity = await Activity.findById(resolvedActivityId).lean();
  if (!activity) throw new HttpError(404, "Không tìm thấy hoạt động.");

  const registration = await Registration.findOne({
    activity: resolvedActivityId,
    volunteer: volunteerId,
    status: { $in: ["approved", "completed"] }
  });
  if (!registration) {
    throw new HttpError(403, `Hồ sơ của bạn tại "${activity.title}" cần được ban tổ chức duyệt trước khi điểm danh.`);
  }

  const expectedQr = String(activity.attendanceToken || "").trim().toLowerCase();
  const expectedSession = String(activity.attendanceSessionCode || "").trim().toLowerCase();
  const sessionExpiresAt = activity.attendanceSessionExpiresAt ? new Date(activity.attendanceSessionExpiresAt) : null;
  const isSessionActive = Boolean(expectedSession && sessionExpiresAt && sessionExpiresAt.getTime() > Date.now());
  const normalizedInput = String(providedToken || "").trim().toLowerCase();

  if (isQrPayload) {
    const qrCheck = verifyQrTotpToken(activity.attendanceToken, activity._id, normalizedInput);
    if (!qrCheck.valid) {
      if (qrCheck.reason === "EXPIRED") {
        throw new HttpError(
          400,
          "Mã QR điểm danh động đã hết hiệu lực (tự động đổi mỗi 30 giây để chống chụp ảnh gửi hộ). Vui lòng quét trực tiếp mã QR mới nhất trên màn hình Ban tổ chức."
        );
      }
      throw new HttpError(
        400,
        "Mã QR điểm danh không chính xác hoặc đã bị làm mới. Vui lòng quét mã QR mới nhất từ ban tổ chức."
      );
    }
  } else {
    const totpTextCheck = verifyQrTotpToken(activity.attendanceToken, activity._id, normalizedInput);
    if (!totpTextCheck.valid) {
      if (!expectedSession) {
        throw new HttpError(400, "Ban tổ chức chưa phát mã phiên điểm danh 10 ký tự. Vui lòng chờ Ban tổ chức gửi mã qua Thông báo hoặc quét mã QR động.");
      }
      if (normalizedInput === expectedSession) {
        if (!isSessionActive) {
          throw new HttpError(400, "Mã phiên điểm danh 10 ký tự đã hết hiệu lực sau 30 giây. Vui lòng chờ Ban tổ chức gửi mã điểm danh mới hoặc quét mã QR động.");
        }
      } else if (!isSessionActive) {
        throw new HttpError(400, "Mã phiên điểm danh 10 ký tự đã hết hạn sau 30 giây hoặc không chính xác. Vui lòng chờ Ban tổ chức gửi mã mới hoặc quét mã QR động.");
      } else {
        throw new HttpError(400, "Mã phiên 10 ký tự không chính xác. Vui lòng kiểm tra mã mới nhất trong mục Thông báo hoặc quét mã QR động.");
      }
    }
  }

  let action = requestedAction === "checkout" ? "checkout" : requestedAction === "checkin" ? "checkin" : "auto";
  if (action === "auto") {
    action = registration.checkedInAt && !registration.checkedOutAt ? "checkout" : "checkin";
  }

  const now = new Date();
  if (action === "checkin") {
    registration.checkedInAt = registration.checkedInAt || now;
    registration.attendanceMode = "qr";
  } else {
    registration.checkedInAt = registration.checkedInAt || now;
    registration.checkedOutAt = now;
    registration.attendanceMode = "qr";
    const diffHours = Math.max(0.5, Math.round(((now - registration.checkedInAt) / 3600000) * 10) / 10);
    if (!registration.verifiedHours) registration.verifiedHours = diffHours;
  }
  await registration.save();

  return {
    message:
      action === "checkin"
        ? `Check-in thành công tại "${activity.title}" lúc ${now.toLocaleTimeString("vi-VN")}!`
        : `Check-out thành công tại "${activity.title}" lúc ${now.toLocaleTimeString("vi-VN")}!`,
    action,
    activityId: String(activity._id),
    activityTitle: activity.title,
    registration: normalizeRegistration(registration)
  };
}

// CONTROLLER VOLUNTEER
// =========================

module.exports = {
  // =========================
  // 1. HỒ SƠ & BẢO MẬT
  // =========================

  async getProfile(req, res) {
    const user = await User.findById(req.user._id).select(PROFILE_FIELDS);
    if (!user) throw new HttpError(404, "Không tìm thấy tài khoản.");
    res.json({ profile: safeUser(user) });
  },

  async updateProfile(req, res) {
    requireObject(req.body);
    if (Object.hasOwn(req.body, "email")) {
      throw new HttpError(400, "Không thể đổi email đăng nhập từ hồ sơ này.");
    }

    const updates = {};
    if (Object.hasOwn(req.body, "name")) {
      updates.name = requiredText(req.body.name, "Họ tên", 80);
    }
    if (Object.hasOwn(req.body, "phone")) {
      updates.phone = optionalText(req.body.phone, "Số điện thoại", 20);
    }
    if (Object.hasOwn(req.body, "bio")) {
      updates.bio = optionalText(req.body.bio, "Giới thiệu", 1000);
    }

    // Hỗ trợ cả định dạng phẳng lẫn nested volunteerProfile từ frontend
    const nested =
      req.body.volunteerProfile && typeof req.body.volunteerProfile === "object" && !Array.isArray(req.body.volunteerProfile)
        ? req.body.volunteerProfile
        : {};

    const readField = (field) => {
      if (Object.hasOwn(nested, field)) return { has: true, value: nested[field] };
      if (Object.hasOwn(req.body, field)) return { has: true, value: req.body[field] };
      return { has: false, value: undefined };
    };

    const profileUpdates = {};
    const regionField = readField("region");
    if (regionField.has) {
      const cleanRegion = optionalText(regionField.value, "Khu vực", 120);
      profileUpdates["volunteerProfile.region"] = cleanRegion;
      updates.region = cleanRegion;
    }

    for (const field of ["skills", "interests", "availability", "availableRegions"]) {
      const item = readField(field);
      if (item.has) {
        const cleanList = stringArray(
          item.value,
          field,
          field === "availability" ? 14 : 30,
          field === "availability" || field === "availableRegions" ? 120 : 80
        );
        profileUpdates[`volunteerProfile.${field}`] = cleanList;
        if (field === "skills" || field === "availability") {
          updates[field] = cleanList;
        }
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { ...updates, ...profileUpdates } },
      { new: true, runValidators: true }
    ).select(PROFILE_FIELDS);

    if (!user) throw new HttpError(404, "Không tìm thấy tài khoản.");
    res.json({ profile: safeUser(user) });
  },

  async updateAvatar(req, res) {
    requireObject(req.body);
    const dataUrl = req.body.dataUrl;

    if (typeof dataUrl !== "string" || dataUrl.length > 1_500_000) {
      throw new HttpError(400, "Ảnh đại diện không hợp lệ hoặc vượt quá 1 MB.");
    }

    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
    if (!match) {
      throw new HttpError(400, "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP.");
    }

    const buffer = Buffer.from(match[2], "base64");
    if (buffer.length === 0 || buffer.length > 1_048_576) {
      throw new HttpError(400, "Ảnh đại diện phải có kích thước tối đa 1 MB.");
    }

    const extension = match[1] === "jpeg" ? "jpg" : match[1];
    const signatures = {
      jpg: buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
      png: buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
      webp: buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP"
    };

    if (!signatures[extension]) {
      throw new HttpError(400, "Nội dung tệp không khớp với định dạng ảnh.");
    }

    // Lưu trực tiếp data URL vào MongoDB để bền vững trên cả Render (ephemeral disk) và local
    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { avatar: dataUrl } },
      { new: true }
    ).select(PROFILE_FIELDS);

    if (!user) throw new HttpError(404, "Không tìm thấy tài khoản.");
    res.json({ profile: safeUser(user) });
  },

  async changePassword(req, res) {
    requireObject(req.body);
    const currentPassword = String(req.body.currentPassword || "");
    const newPassword = String(req.body.newPassword || "");
    const confirmPassword = String(req.body.confirmPassword || "");

    if (!currentPassword || currentPassword.length > 256) {
      throw new HttpError(400, "Vui lòng nhập mật khẩu hiện tại.");
    }
    if (newPassword.length < 8 || newPassword.length > 256) {
      throw new HttpError(400, "Mật khẩu mới phải có từ 8 đến 256 ký tự.");
    }
    if (newPassword !== confirmPassword) {
      throw new HttpError(400, "Mật khẩu nhập lại chưa khớp.");
    }
    if (newPassword === currentPassword) {
      throw new HttpError(400, "Mật khẩu mới phải khác mật khẩu hiện tại.");
    }

    const result = await authService.changePassword(req.user._id, currentPassword, newPassword);
    if (!result.ok) {
      if (result.reason === "NOT_FOUND") {
        throw new HttpError(404, "Không tìm thấy tài khoản.");
      }
      throw new HttpError(400, "Mật khẩu hiện tại không chính xác.");
    }

    setSessionCookie(res, jwt.sign(req.user._id));
    await Notification.create({
      recipient: req.user._id,
      type: "security",
      title: "Bảo mật tài khoản",
      message: "Mật khẩu tài khoản tình nguyện viên của bạn vừa được thay đổi thành công."
    }).catch(() => {});

    res.json({ message: "Đổi mật khẩu thành công." });
  },

  // =========================
  // 2. HOẠT ĐỘNG TÌNH NGUYỆN (ĐỒNG BỘ COLLECTION activities + registrations)
  // =========================

  async listActivities(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const today = startOfToday();

    const andConditions = [
      { status: "open" },
      {
        $or: [
          { endDate: { $gte: today } },
          { endDate: null, startDate: { $gte: today } },
          { endDate: { $exists: false }, startDate: { $gte: today } }
        ]
      }
    ];

    if (req.query.location) {
      const loc = escapeRegex(String(req.query.location).trim().slice(0, 200));
      if (loc) andConditions.push({ location: new RegExp(loc, "i") });
    }

    if (req.query.category) {
      const cat = escapeRegex(String(req.query.category).trim().slice(0, 100));
      if (cat) andConditions.push({ category: new RegExp(cat, "i") });
    }

    if (req.query.startDate) {
      const start = new Date(String(req.query.startDate));
      if (Number.isNaN(start.getTime())) {
        throw new HttpError(400, "Ngày bắt đầu không hợp lệ.");
      }
      andConditions.push({ startDate: { $gte: start } });
    }

    if (req.query.endDate) {
      const end = new Date(String(req.query.endDate));
      if (Number.isNaN(end.getTime())) {
        throw new HttpError(400, "Ngày kết thúc không hợp lệ.");
      }
      andConditions.push({ startDate: { $lte: end } });
    }

    if (req.query.q) {
      const keyword = escapeRegex(String(req.query.q).trim().slice(0, 100));
      if (keyword) {
        const regex = new RegExp(keyword, "i");
        andConditions.push({
          $or: [
            { title: regex },
            { description: regex },
            { location: regex },
            { category: regex },
            { "tasks.name": regex },
            { "tasks.requiredSkills": regex },
            { "tasks.preferredSkills": regex }
          ]
        });
      }
    }

    const filter = { $and: andConditions };

    const [activities, total] = await Promise.all([
      Activity.find(filter)
        .populate("organizer", "name organizationName avatar isActive organizationStatus")
        .sort({ startDate: 1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Activity.countDocuments(filter)
    ]);

    const visibleActivities = activities.filter(
      (act) => act.organizer?.isActive !== false && act.organizer?.organizationStatus !== "rejected"
    );
    const { approvedMap, taskFilledMap } = await computeActivityCounts(visibleActivities.map((a) => a._id));
    const normalizedActivities = visibleActivities.map((act) =>
      normalizeActivity(act, approvedMap.get(String(act._id)) || 0, taskFilledMap)
    );

    res.json({
      activities: normalizedActivities,
      pagination: { page, limit, total: visibleActivities.length }
    });
  },

  async getActivity(req, res) {
    const activityId = objectId(req.params.activityId, "Hoạt động");
    const activity = await Activity.findById(activityId)
      .populate("organizer", "name organizationName avatar")
      .lean();

    if (!activity) throw new HttpError(404, "Không tìm thấy hoạt động.");

    const { approvedMap, taskFilledMap } = await computeActivityCounts([activity._id]);
    res.json({
      activity: normalizeActivity(activity, approvedMap.get(String(activity._id)) || 0, taskFilledMap)
    });
  },

  async registerForActivity(req, res) {
    const activityId = objectId(req.params.activityId, "Hoạt động");
    const volunteerId = req.user._id;

    const activity = await Activity.findById(activityId);
    if (!activity) throw new HttpError(404, "Không tìm thấy hoạt động.");
    if (activity.status !== "open") {
      throw new HttpError(400, "Hoạt động hiện không mở đăng ký.");
    }

    const endLimit = activity.endDate || activity.startDate;
    if (endLimit && new Date(endLimit) < startOfToday()) {
      throw new HttpError(400, "Hoạt động đã kết thúc, không thể đăng ký.");
    }

    const existing = await Registration.findOne({ activity: activityId, volunteer: volunteerId });
    if (existing && existing.status !== "cancelled") {
      throw new HttpError(409, "Bạn đã đăng ký hoạt động này rồi.");
    }

    const capacity = Number(activity.totalNeeded) || 0;
    if (capacity > 0) {
      const currentCount = await Registration.countDocuments({
        activity: activityId,
        status: { $in: ["pending", "approved", "completed"] }
      });
      if (currentCount >= capacity) {
        throw new HttpError(409, "Hoạt động đã đủ số lượng tình nguyện viên.");
      }
    }

    const volUser = await User.findById(volunteerId).select(PROFILE_FIELDS).lean();
    const vp = volUser?.volunteerProfile || {};
    const skills = [...new Set([...(vp.skills || []), ...(volUser?.skills || [])].filter(Boolean))];
    const availability = [...new Set([...(vp.availability || []), ...(volUser?.availability || [])].filter(Boolean))];

    const requestedTaskId = req.body && req.body.taskId ? String(req.body.taskId) : "";
    const chosenTask =
      (activity.tasks || []).find((t) => String(t._id) === requestedTaskId) ||
      (activity.tasks || [])[0] ||
      null;
    const note = req.body && req.body.note ? String(req.body.note).trim().slice(0, 300) : "";

    let registration;
    if (existing) {
      existing.status = "pending";
      existing.applicantName = volUser?.name || req.user.name;
      existing.applicantEmail = volUser?.email || req.user.email || "";
      existing.applicantPhone = volUser?.phone || req.user.phone || "";
      existing.skills = skills;
      existing.availability = availability;
      existing.taskId = chosenTask ? chosenTask._id : null;
      existing.taskName = chosenTask ? chosenTask.name : "Nhiệm vụ chung";
      existing.note = note;
      existing.reviewNote = "";
      registration = await existing.save();
    } else {
      registration = await Registration.create({
        activity: activity._id,
        organizer: activity.organizer,
        volunteer: volunteerId,
        applicantName: volUser?.name || req.user.name,
        applicantEmail: volUser?.email || req.user.email || "",
        applicantPhone: volUser?.phone || req.user.phone || "",
        skills,
        availability,
        taskId: chosenTask ? chosenTask._id : null,
        taskName: chosenTask ? chosenTask.name : "Nhiệm vụ chung",
        status: "pending",
        note
      });
    }

    res.status(201).json({
      message: "Đăng ký tham gia hoạt động thành công. Ban tổ chức sẽ xét duyệt sớm nhất.",
      application: normalizeRegistration(registration)
    });
  },

  async cancelRegistration(req, res) {
    const activityId = objectId(req.params.activityId, "Hoạt động");
    const volunteerId = req.user._id;

    const registration = await Registration.findOne({
      activity: activityId,
      volunteer: volunteerId,
      status: { $in: ["pending", "approved"] }
    });

    if (!registration) {
      throw new HttpError(404, "Không tìm thấy đăng ký để hủy.");
    }

    registration.status = "cancelled";
    await registration.save();

    res.json({
      message: "Đã hủy đăng ký hoạt động.",
      application: normalizeRegistration(registration)
    });
  },

  async checkInActivity(req, res) {
    requireObject(req.body);
    const activityId = objectId(req.params.activityId, "Hoạt động");
    const rawCode = String(req.body.code || "").trim();
    const action = req.body.action === "checkout" ? "checkout" : req.body.action === "auto" ? "auto" : "checkin";

    const result = await performVolunteerAttendanceCheck({
      volunteerId: req.user._id,
      activityId,
      rawCode,
      requestedAction: action
    });
    res.json(result);
  },

  async scanAttendanceQr(req, res) {
    requireObject(req.body);
    const rawCode = String(req.body.qrData || req.body.code || "").trim();
    const fallbackActivityId = String(req.body.activityId || "").trim();
    const requestedAction = ["checkin", "checkout", "auto"].includes(req.body.action) ? req.body.action : "auto";

    const result = await performVolunteerAttendanceCheck({
      volunteerId: req.user._id,
      activityId: fallbackActivityId,
      rawCode,
      requestedAction
    });
    res.json(result);
  },

  async listRegistrations(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const filter = { volunteer: req.user._id };

    const [regs, total] = await Promise.all([
      Registration.find(filter)
        .populate({
          path: "activity",
          select: "title description location category startDate endDate timeRange totalNeeded status coverImage tasks organizer announcements",
          populate: { path: "organizer", select: "name organizationName" }
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Registration.countDocuments(filter)
    ]);

    const activityIds = regs.map((r) => r.activity?._id).filter(Boolean);
    const { approvedMap, taskFilledMap } = await computeActivityCounts(activityIds);
    const registrations = regs.map((r) => normalizeRegistration(r, taskFilledMap, approvedMap));

    res.json({
      registrations,
      pagination: { page, limit, total }
    });
  },

  // =========================
  // 3. CHIẾN DỊCH TIẾP SỨC (ĐỒNG BỘ COLLECTION supportcampaigns + contributions)
  // =========================

  async listCampaigns(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const filter = { status: "active", deadline: { $gte: startOfToday() } };

    if (req.query.q) {
      const keyword = escapeRegex(String(req.query.q).trim().slice(0, 100));
      if (keyword) {
        const regex = new RegExp(keyword, "i");
        filter.$or = [
          { title: regex },
          { description: regex },
          { situation: regex },
          { receiveAddress: regex }
        ];
      }
    }

    const [rawCampaigns, total] = await Promise.all([
      SupportCampaign.find(filter)
        .populate("organizer", "name organizationName avatar isActive organizationStatus sepayConnectedAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SupportCampaign.countDocuments(filter)
    ]);

    const visibleCampaigns = rawCampaigns.filter(
      (c) => c.organizer?.isActive !== false && c.organizer?.organizationStatus !== "rejected"
    );
    res.json({
      campaigns: visibleCampaigns.map(normalizeCampaign),
      pagination: { page, limit, total: visibleCampaigns.length }
    });
  },

  async getCampaign(req, res) {
    const campaignId = objectId(req.params.campaignId, "Chiến dịch");
    const campaign = await SupportCampaign.findById(campaignId)
      .populate("organizer", "name organizationName avatar sepayConnectedAt")
      .lean();

    if (!campaign) throw new HttpError(404, "Không tìm thấy chiến dịch.");
    res.json({ campaign: normalizeCampaign(campaign) });
  },

  // =========================
  // 4. ĐÓNG GÓP / TIẾP SỨC (ĐỒNG BỘ COLLECTION contributions)
  // =========================

  async createDonation(req, res) {
    requireObject(req.body);
    const campaignId = objectId(req.params.campaignId, "Chiến dịch");

    const campaign = await SupportCampaign.findOne({ _id: campaignId, status: "active" });
    if (!campaign) {
      throw new HttpError(404, "Chiến dịch không tồn tại hoặc hiện không còn tiếp nhận.");
    }

    const rawKind = requiredText(req.body.kind, "Hình thức tiếp sức", 20);
    if (!["money", "in_kind", "items"].includes(rawKind)) {
      throw new HttpError(400, "Hình thức tiếp sức không hợp lệ.");
    }
    const isMoney = rawKind === "money";

    if (isMoney && campaign.supportType === "items") {
      throw new HttpError(400, "Chiến dịch này chỉ tiếp nhận hiện vật.");
    }
    if (!isMoney && campaign.supportType === "money") {
      throw new HttpError(400, "Chiến dịch này chỉ tiếp nhận ủng hộ tài chính.");
    }

    const user = await User.findById(req.user._id).select("name email phone").lean();
    if (!user) throw new HttpError(404, "Không tìm thấy tài khoản.");

    const rawProofList = [];
    if (Array.isArray(req.body.proofImages)) {
      req.body.proofImages.slice(0, 6).forEach((item) => {
        if (item) rawProofList.push(String(item).trim());
      });
    } else if (req.body.proofImage) {
      rawProofList.push(String(req.body.proofImage).trim());
    }

    const safeProofImages = [];
    for (const rawImg of rawProofList) {
      const match = rawImg.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      const byteLen = match ? Buffer.byteLength(match[2].replace(/\s+/g, ""), "base64") : 0;
      if (!match || byteLen === 0 || byteLen > 1200 * 1024) {
        throw new HttpError(400, "Mỗi ảnh đính kèm phải là PNG/JPG/WebP dung lượng tối đa 1.2MB (tối đa 6 ảnh).");
      }
      safeProofImages.push(`data:image/${match[1]};base64,${match[2].replace(/\s+/g, "")}`);
    }
    const safeProofImage = safeProofImages[0] || "";

    const txSuffix = crypto.randomBytes(3).toString("hex").toUpperCase();
    const paymentCode = isMoney ? `VCON${txSuffix}` : "";
    const contribData = {
      campaign: campaign._id,
      organizer: campaign.organizer,
      donor: req.user._id,
      donorName: requiredText(user.name, "Họ tên người tiếp sức", 80),
      donorContact: user.phone || user.email || "",
      kind: isMoney ? "money" : "items",
      transactionCode: `${isMoney ? "VC-TX" : "VC-HV"}-${new Date().getFullYear()}-${txSuffix}`,
      paymentCode,
      reconcileSource: "manual",
      proofImage: safeProofImage,
      proofImages: safeProofImages,
      note: optionalText(req.body.note, "Ghi chú", 300),
      deliveryMethod: optionalText(req.body.deliveryMethod, "Phương thức bàn giao", 100),
      status: "pending"
    };

    if (isMoney) {
      contribData.amount = positiveInteger(req.body.amount, "Số tiền tiếp sức", 1000000000000, 10000);
      contribData.bankName = campaign.bankName || "";
      contribData.bankCode = campaign.bankCode || "";
      contribData.accountNumber = campaign.accountNumber || "";
      contribData.accountName = campaign.accountName || "";
      contribData.deliveryMethod = "Chuyển khoản ngân hàng (VietQR)";
    } else {
      const rawItems = Array.isArray(req.body.itemsList) ? req.body.itemsList : [];
      const cleanedItems = rawItems
        .map((it) => ({
          name: optionalText(it?.name, "Tên món đồ", 140),
          quantity: Math.max(1, Math.min(100000, Number.parseInt(it?.quantity, 10) || 1)),
          unit: optionalText(it?.unit, "Đơn vị", 30) || "phần",
          condition: optionalText(it?.condition, "Tình trạng", 60) || optionalText(req.body.itemCondition, "Tình trạng", 60) || "Mới 100%"
        }))
        .filter((it) => Boolean(it.name))
        .slice(0, 20);

      if (cleanedItems.length) {
        contribData.itemsList = cleanedItems;
        contribData.itemName = cleanedItems.map((it) => it.name).join(", ").slice(0, 300);
        contribData.itemQuantity = cleanedItems.reduce((sum, it) => sum + it.quantity, 0);
        contribData.itemUnit = cleanedItems.length === 1 ? cleanedItems[0].unit : "món";
        contribData.itemCondition = cleanedItems[0].condition;
      } else {
        const singleName = requiredText(
          req.body.itemDescription || req.body.itemName,
          "Tên hiện vật",
          300
        );
        const singleQty = positiveInteger(
          req.body.quantity ?? req.body.itemQuantity,
          "Số lượng hiện vật",
          100000,
          1
        );
        const singleUnit = optionalText(req.body.itemUnit, "Đơn vị", 30) || "phần";
        const singleCondition = optionalText(req.body.itemCondition, "Tình trạng", 60) || "Mới 100%";
        contribData.itemName = singleName;
        contribData.itemQuantity = singleQty;
        contribData.itemUnit = singleUnit;
        contribData.itemCondition = singleCondition;
        contribData.itemsList = [{ name: singleName, quantity: singleQty, unit: singleUnit, condition: singleCondition }];
      }

      contribData.itemCategory = optionalText(req.body.itemCategory, "Danh mục vật phẩm", 80) || "Nhu yếu phẩm & Hiện vật";
      contribData.deliveryMethod =
        contribData.deliveryMethod === "Ship / Chuyển phát"
          ? "Ship / Chuyển phát"
          : "Gửi trực tiếp tại điểm tập kết";
      contribData.deliveryStatus =
        contribData.deliveryMethod === "Ship / Chuyển phát" && req.body.deliveryStatus === "in_transit"
          ? "in_transit"
          : "pending";
      contribData.appointmentTime = optionalText(req.body.appointmentTime, "Thời gian hẹn giao nhận", 120);
      contribData.deliveryAddress = optionalText(req.body.deliveryAddress, "Địa điểm giao nhận", 240) || campaign.receiveAddress || "";
    }

    const created = await Contribution.create(contribData);
    const populated = await Contribution.findById(created._id)
      .populate("campaign", "title receiveAddress status bankName bankCode accountNumber accountName")
      .populate("organizer", "organizationName name sepayConnectedAt")
      .lean();
    res.status(201).json({
      message: isMoney
        ? "Đã tạo mã VietQR chuyển khoản trực tiếp đến Ban tổ chức!"
        : "Đã ghi nhận lịch sử quyên góp hiện vật! Ban tổ chức sẽ xác nhận khi tiếp nhận.",
      donation: normalizeDonation(populated || created)
    });
  },

  async listDonations(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const filter = { donor: req.user._id };
    if (req.query.kind === "money") filter.kind = "money";
    else if (req.query.kind === "in_kind" || req.query.kind === "items") filter.kind = "items";

    const [rawDonations, total] = await Promise.all([
      Contribution.find(filter)
        .populate("campaign", "title receiveAddress status bankName bankCode accountNumber accountName")
        .populate("organizer", "organizationName name")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Contribution.countDocuments(filter)
    ]);

    res.json({
      donations: rawDonations.map(normalizeDonation),
      pagination: { page, limit, total }
    });
  },

  async getDonationStatus(req, res) {
    const donationId = objectId(req.params.donationId, "Khoản quyên góp");
    const contrib = await Contribution.findOne({ _id: donationId, donor: req.user._id })
      .populate("campaign", "title receiveAddress status bankName bankCode accountNumber accountName raisedAmount targetAmount")
      .populate("organizer", "organizationName name")
      .lean();
    if (!contrib) throw new HttpError(404, "Không tìm thấy khoản quyên góp.");
    res.json({
      status: contrib.status,
      reconcileSource: contrib.reconcileSource || "manual",
      receiptCode: contrib.receiptCode || "",
      confirmedAt: contrib.confirmedAt || null,
      donation: normalizeDonation(contrib)
    });
  },

  async attachDonationProof(req, res) {
    requireObject(req.body);
    const donationId = objectId(req.params.donationId, "Khoản quyên góp");
    const contrib = await Contribution.findOne({ _id: donationId, donor: req.user._id });
    if (!contrib) throw new HttpError(404, "Không tìm thấy khoản quyên góp.");

    const rawList = Array.isArray(req.body.proofImages)
      ? req.body.proofImages.slice(0, 6)
      : req.body.proofImage
        ? [req.body.proofImage]
        : [];
    if (!rawList.length) {
      throw new HttpError(400, "Vui lòng chọn ít nhất 1 ảnh chụp biên lai.");
    }

    const safeImages = [];
    for (const rawImg of rawList) {
      const str = String(rawImg || "").trim();
      const match = str.match(/^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=\s]+)$/);
      const byteLen = match ? Buffer.byteLength(match[2].replace(/\s+/g, ""), "base64") : 0;
      if (!match || byteLen === 0 || byteLen > 1200 * 1024) {
        throw new HttpError(400, "Mỗi ảnh biên lai phải là PNG/JPG/WebP dung lượng tối đa 1.2MB.");
      }
      safeImages.push(`data:image/${match[1]};base64,${match[2].replace(/\s+/g, "")}`);
    }

    const existing = Array.isArray(contrib.proofImages) ? contrib.proofImages.filter(Boolean) : [];
    const merged = [...existing, ...safeImages].slice(0, 6);
    contrib.proofImages = merged;
    contrib.proofImage = merged[0] || "";
    await contrib.save();

    res.json({
      message: `Đã đính kèm ${safeImages.length} ảnh biên lai vào giao dịch.`,
      proofCount: merged.length
    });
  },

  async getReceipt(req, res) {
    const donationId = objectId(req.params.donationId, "Khoản tiếp sức");
    const contrib = await Contribution.findOne({ _id: donationId, donor: req.user._id })
      .populate("campaign", "title receiveAddress")
      .lean();

    if (!contrib) throw new HttpError(404, "Không tìm thấy khoản tiếp sức.");
    if (contrib.status !== "confirmed") {
      throw new HttpError(409, "Biên nhận sẽ được cấp sau khi ban tổ chức xác nhận đã nhận khoản tiếp sức.");
    }

    const receiptCode = contrib.receiptCode || `VC-RCP-${String(contrib._id).slice(-6).toUpperCase()}`;
    res.json({
      receipt: {
        receiptCode,
        campaign: contrib.campaign?.title || "Chiến dịch Tiếp sức",
        donorName: contrib.donorName,
        kind: contrib.kind === "money" ? "money" : "in_kind",
        amount: contrib.kind === "money" ? contrib.amount : undefined,
        itemDescription: contrib.kind !== "money" ? contrib.itemName : undefined,
        quantity: contrib.kind !== "money" ? contrib.itemQuantity : undefined,
        itemUnit: contrib.kind !== "money" ? contrib.itemUnit || "phần" : undefined,
        issuedAt: contrib.confirmedAt || contrib.updatedAt
      }
    });
  },

  async downloadReceipt(req, res) {
    const donationId = objectId(req.params.donationId, "Khoản tiếp sức");
    const contrib = await Contribution.findOne({ _id: donationId, donor: req.user._id })
      .populate("campaign", "title receiveAddress")
      .populate("organizer", "organizationName name")
      .lean();

    if (!contrib) throw new HttpError(404, "Không tìm thấy khoản tiếp sức.");
    if (contrib.status !== "confirmed") {
      throw new HttpError(409, "Biên nhận sẽ được cấp sau khi ban tổ chức xác nhận đã nhận khoản tiếp sức.");
    }

    const receiptCode = contrib.receiptCode || `VC-RCP-${String(contrib._id).slice(-6).toUpperCase()}`;
    const details = contrib.kind === "money"
      ? `<div class="row"><span class="label">Số tiền:</span> ${escapeHtml(formatMoney(contrib.amount))}</div>`
      : `<div class="row"><span class="label">Hiện vật:</span> ${escapeHtml(contrib.itemName)}</div>
         <div class="row"><span class="label">Số lượng:</span> ${escapeHtml(`${contrib.itemQuantity} ${contrib.itemUnit || "phần"}`)}</div>`;

    const content = `
      <div class="row"><span class="label">Mã biên nhận:</span> ${escapeHtml(receiptCode)}</div>
      <div class="row"><span class="label">Người tiếp sức:</span> ${escapeHtml(contrib.donorName)}</div>
      <div class="row"><span class="label">Chiến dịch:</span> ${escapeHtml(contrib.campaign?.title || "Chiến dịch Tiếp sức")}</div>
      <div class="row"><span class="label">Đơn vị tiếp nhận:</span> ${escapeHtml(contrib.organizer?.organizationName || contrib.organizer?.name || "Ban tổ chức V-CONNECT")}</div>
      ${details}
      <div class="row"><span class="label">Ngày xác nhận:</span> ${escapeHtml(formatDate(contrib.confirmedAt || contrib.updatedAt))}</div>
      <div class="row"><span class="label">Trạng thái:</span> Đã được ban tổ chức xác nhận tiếp nhận</div>
    `;

    const filename = `bien-nhan-${String(receiptCode).replace(/[^a-zA-Z0-9_-]/g, "-")}.html`;
    return downloadHtml(res, filename, "BIÊN NHẬN TIẾP SỨC", content);
  },

  // =========================
  // 5. HÀNH TRÌNH TÌNH NGUYỆN (ĐỒNG BỘ TỪ registrations + contributions)
  // =========================

  async getJourney(req, res) {
    const volunteerId = req.user._id;

    const [allRegs, allContribs, volUser] = await Promise.all([
      Registration.find({ volunteer: volunteerId })
        .populate({
          path: "activity",
          select: "title location category startDate endDate timeRange status coverImage tasks organizer",
          populate: { path: "organizer", select: "name organizationName" }
        })
        .sort({ createdAt: -1 })
        .lean(),
      Contribution.find({ donor: volunteerId })
        .populate("campaign", "title receiveAddress status bankName bankCode accountNumber accountName")
        .populate("organizer", "organizationName name")
        .sort({ createdAt: -1 })
        .lean(),
      User.findById(volunteerId).select("volunteerProfile.verifiedSkills skills").lean()
    ]);

    const totalApplications = allRegs.length;
    const pendingApplications = allRegs.filter((r) => r.status === "pending").length;
    const approvedApplications = allRegs.filter((r) => r.status === "approved").length;
    const completedRegs = allRegs.filter((r) => r.status === "completed");
    const completedApplications = completedRegs.length;
    const verifiedHours = Math.round(
      allRegs.reduce((sum, r) => sum + (Number(r.verifiedHours) || 0), 0) * 10
    ) / 10;

    const certifiedRegs = allRegs.filter((r) => Boolean(r.certificateCode));
    const totalCertificates = certifiedRegs.length;

    const totalDonations = allContribs.length;
    const confirmedContribs = allContribs.filter((c) => c.status === "confirmed");
    const confirmedDonations = confirmedContribs.length;
    const totalMoneyDonated = confirmedContribs
      .filter((c) => c.kind === "money")
      .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
    const confirmedItemQuantity = confirmedContribs
      .filter((c) => c.kind !== "money")
      .reduce((sum, c) => sum + (Number(c.itemQuantity) || 0), 0);

    const skillSet = new Set(volUser?.volunteerProfile?.verifiedSkills || []);
    completedRegs.forEach((r) => {
      (r.skills || []).forEach((s) => skillSet.add(s));
      const taskObj = (r.activity?.tasks || []).find((t) => String(t._id) === String(r.taskId));
      (taskObj?.requiredSkills || []).forEach((s) => skillSet.add(s));
    });

    const awardedBadges = allRegs.map((r) => r.badge).filter(Boolean);
    const badges = buildMilestoneBadges(completedApplications, verifiedHours, confirmedDonations, awardedBadges);

    res.json({
      journey: {
        summary: {
          totalApplications,
          pendingApplications,
          approvedApplications,
          completedApplications,
          verifiedHours,
          totalDonations,
          confirmedDonations,
          totalMoneyDonated,
          confirmedItemQuantity,
          totalCertificates,
          verifiedSkills: [...skillSet],
          badges
        },
        recentApplications: allRegs.slice(0, 10).map((r) => normalizeRegistration(r)),
        recentDonations: allContribs.slice(0, 10).map(normalizeDonation),
        recentCertificates: certifiedRegs.slice(0, 10).map((r) => ({
          _id: r._id,
          code: r.certificateCode,
          activity: r.activity,
          verifiedHours: Number(r.verifiedHours) || 0,
          badge: r.badge || "",
          rating: r.rating || null,
          issuedAt: r.certificateIssuedAt || r.updatedAt
        }))
      }
    });
  },

  // =========================
  // 6. GIẤY CHỨNG NHẬN ĐIỆN TỬ (ĐỒNG BỘ TỪ registrations.certificateCode)
  // =========================

  async listCertificates(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const filter = {
      volunteer: req.user._id,
      certificateCode: { $exists: true, $ne: "" }
    };

    const [regs, total] = await Promise.all([
      Registration.find(filter)
        .populate("activity", "title location startDate endDate tasks")
        .populate("organizer", "name organizationName")
        .sort({ certificateIssuedAt: -1, updatedAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Registration.countDocuments(filter)
    ]);

    const certificates = regs.map((r) => {
      const taskObj = (r.activity?.tasks || []).find((t) => String(t._id) === String(r.taskId));
      const verifiedSkills = [
        ...new Set([...(taskObj?.requiredSkills || []), ...(r.skills || [])].filter(Boolean))
      ];
      return {
        _id: r._id,
        code: r.certificateCode,
        activity: r.activity,
        taskName: r.taskName || "Nhiệm vụ chung",
        issuedBy: r.organizer,
        verifiedHours: Number(r.verifiedHours) || 0,
        verifiedSkills,
        badge: r.badge || "",
        rating: r.rating || null,
        evaluationNote: r.evaluationNote || "",
        issuedAt: r.certificateIssuedAt || r.updatedAt,
        qrUrl: `/api/volunteer/certificates/${encodeURIComponent(r._id)}/qr.png`
      };
    });

    res.json({
      certificates,
      pagination: { page, limit, total }
    });
  },

  async certificateQr(req, res) {
    const certId = objectId(req.params.certificateId, "Giấy chứng nhận");
    const reg = await Registration.findOne({
      _id: certId,
      volunteer: req.user._id,
      certificateCode: { $exists: true, $ne: "" }
    })
      .populate("activity", "title")
      .lean();

    if (!reg) throw new HttpError(404, "Không tìm thấy giấy chứng nhận.");

    const payload = JSON.stringify({
      type: "V-CONNECT_CERTIFICATE",
      code: reg.certificateCode,
      volunteer: reg.applicantName,
      activity: reg.activity?.title || "",
      hours: reg.verifiedHours,
      issuedAt: reg.certificateIssuedAt || reg.updatedAt
    });
    const png = await QRCode.toBuffer(payload, { type: "png", width: 260, margin: 1, errorCorrectionLevel: "M" });
    res.set("Content-Type", "image/png");
    res.set("Cache-Control", "no-store");
    return res.send(png);
  },

  async downloadCertificate(req, res) {
    const certId = objectId(req.params.certificateId, "Giấy chứng nhận");
    const reg = await Registration.findOne({
      _id: certId,
      volunteer: req.user._id,
      certificateCode: { $exists: true, $ne: "" }
    })
      .populate("activity", "title location startDate endDate tasks")
      .populate("organizer", "name organizationName")
      .lean();

    if (!reg) throw new HttpError(404, "Không tìm thấy giấy chứng nhận.");

    const qrPayload = JSON.stringify({
      type: "V-CONNECT_CERTIFICATE",
      code: reg.certificateCode,
      volunteer: reg.applicantName || req.user.name,
      activity: reg.activity?.title || "",
      hours: reg.verifiedHours,
      issuedAt: reg.certificateIssuedAt || reg.updatedAt
    });
    const qrDataUrl = await QRCode.toDataURL(qrPayload, { width: 260, margin: 1, errorCorrectionLevel: "M" });

    return res.render("dashboard/pages/organizer-certificate", {
      title: `Chứng nhận ${reg.certificateCode}`,
      registration: {
        ...reg,
        applicantName: reg.applicantName || req.user.name
      },
      organizerName: reg.organizer?.organizationName || reg.organizer?.name || "Ban tổ chức V-CONNECT",
      representativeName: reg.organizer?.name || reg.organizer?.organizationName || "Ban tổ chức V-CONNECT",
      qrDataUrl,
      backUrl: `${paths.volunteer.home}#hanh-trinh`,
      formatDateVi: formatDate,
      formatDisplayName
    });
  },

  // =========================
  // 7. THÔNG BÁO TỪ BAN TỔ CHỨC & HỆ THỐNG
  // =========================

  async listNotifications(req, res) {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipient: req.user._id })
        .populate("sender", "name organizationName role")
        .populate("activity", "title")
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Notification.countDocuments({ recipient: req.user._id, isRead: false })
    ]);

    res.json({ notifications, unreadCount });
  },

  async markNotificationRead(req, res) {
    const notifId = objectId(req.params.notificationId, "Thông báo");
    const updated = await Notification.findOneAndUpdate(
      { _id: notifId, recipient: req.user._id },
      { $set: { isRead: true } },
      { new: true }
    ).lean();
    if (!updated) throw new HttpError(404, "Không tìm thấy thông báo.");
    const unreadCount = await Notification.countDocuments({ recipient: req.user._id, isRead: false });
    res.json({ notification: updated, unreadCount });
  },

  async markAllNotificationsRead(req, res) {
    await Notification.updateMany({ recipient: req.user._id, isRead: false }, { $set: { isRead: true } });
    res.json({ message: "Đã đánh dấu tất cả thông báo là đã đọc.", unreadCount: 0 });
  }
};
