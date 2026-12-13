const crypto = require("crypto");
const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Activity = require("../models/Activity");
const Contribution = require("../models/Contribution");
const Notification = require("../models/Notification");
const OrganizationKyc = require("../models/OrganizationKyc");
const Registration = require("../models/Registration");
const SupportCampaign = require("../models/SupportCampaign");
const User = require("../models/User");
const paths = require("../utils/routePaths");
const { renderDashboard, redirectWithFlash, readFlash, formatDisplayName } = require("../utils/dashboardView");
const { recordAudit } = require("../utils/auditLogger");
const vietqr = require("../utils/vietqr");
const paymentGateway = require("../utils/paymentGateway");
const { generateCurrentQrTotp } = require("../utils/attendanceTotp");
const {
  confirmContributionRecord,
  recalculateCampaignProgress: sharedRecalcCampaign,
  parseStatementCsv
} = require("../utils/donationReconcile");

const CATEGORIES = ["Môi trường", "Cứu trợ khẩn cấp", "Giáo dục", "Y tế cộng đồng", "An sinh xã hội"];
const BADGES = [
  "Tình nguyện viên xuất sắc",
  "Nhiệt huyết cộng đồng",
  "Người dẫn đầu",
  "Trái tim xanh",
  "Hỗ trợ tận tâm"
];
const STANDARD_TASKS = [
  "Hậu cần",
  "Điều phối & Đón tiếp",
  "Truyền thông & Chụp ảnh",
  "Sơ cứu & Y tế",
  "Văn nghệ & Hoạt náo",
  "Giảng dạy & Hỗ trợ học tập",
  "Vận chuyển & Phân phát quà",
  "Vệ sinh & Môi trường",
  "Kỹ thuật & Âm thanh",
  "Hỗ trợ chung"
];

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ""));
}

function getOrganizerBlockMessage(user) {
  const status = (user && user.organizationStatus) || "verified";
  if (status === "verified") return null;
  if (status === "unverified") {
    return "Tài khoản của bạn chưa xác minh tổ chức (KYC). Vui lòng hoàn tất hồ sơ xác minh trước khi đăng hoạt động hoặc chiến dịch.";
  }
  if (status === "pending") {
    return "Hồ sơ xác minh Ban tổ chức đang chờ Quản trị viên phê duyệt nên chưa thể tạo hoạt động hoặc chiến dịch mới.";
  }
  if (status === "needs_info") {
    return "Quản trị viên yêu cầu bổ sung hồ sơ xác minh trước khi tạo hoạt động hoặc chiến dịch mới.";
  }
  return user && user.kycRejectionReason
    ? `Hồ sơ xác minh đã bị từ chối (${user.kycRejectionReason}). Vui lòng cập nhật và nộp lại hồ sơ KYC.`
    : "Hồ sơ xác minh Ban tổ chức đã bị từ chối nên chưa thể tạo hoạt động hoặc chiến dịch mới.";
}

function parseKycDataUrl(dataUrl, fileName) {
  const str = String(dataUrl || "").trim();
  const match = str.match(/^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!match) {
    return { ok: false, error: "Định dạng tệp không hợp lệ. Chỉ hỗ trợ PDF, JPG, PNG." };
  }
  const mimeType = match[1];
  const base64Clean = match[2].replace(/\s+/g, "");
  const buf = Buffer.from(base64Clean, "base64");
  if (!buf.length || buf.length > OrganizationKyc.KYC_MAX_FILE_BYTES) {
    return { ok: false, error: "Kích thước tệp vượt quá giới hạn tối đa 5MB." };
  }
  const safeName = String(fileName || `document.${mimeType === "application/pdf" ? "pdf" : mimeType === "image/png" ? "png" : "jpg"}`)
    .replace(/[^a-zA-Z0-9._\-\u00C0-\u1EF9 ]/g, "_")
    .trim()
    .slice(0, 180) || "document";
  return {
    ok: true,
    mimeType,
    sizeBytes: buf.length,
    fileName: safeName,
    dataUrl: `data:${mimeType};base64,${base64Clean}`
  };
}

function toArray(value) {
  if (Array.isArray(value)) return value;
  if (value === undefined || value === null) return [];
  return [value];
}

function parseList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function parseDateInput(value, fallback = null) {
  if (!value) return fallback;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function parseTasksFromBody(body) {
  const names = toArray(body.taskName);
  const neededList = toArray(body.taskNeeded);
  const reqSkillsList = toArray(body.taskRequiredSkills);
  const prefSkillsList = toArray(body.taskPreferredSkills);
  const ids = toArray(body.taskId);

  const tasks = [];
  const count = Math.max(names.length, neededList.length);
  for (let i = 0; i < count; i += 1) {
    const name = String(names[i] || "").trim().slice(0, 140);
    if (!name) continue;
    const needed = Math.max(1, Math.min(5000, Number.parseInt(neededList[i], 10) || 1));
    const task = {
      name,
      needed,
      requiredSkills: parseList(reqSkillsList[i]),
      preferredSkills: parseList(prefSkillsList[i])
    };
    if (ids[i] && isValidId(ids[i])) {
      task._id = new mongoose.Types.ObjectId(String(ids[i]));
    }
    tasks.push(task);
  }
  return tasks;
}

function parseNeededItemsFromBody(body) {
  const names = toArray(body.itemName);
  const qtyList = toArray(body.itemTargetQty);
  const units = toArray(body.itemUnit);
  const ids = toArray(body.itemId);

  const items = [];
  const count = Math.max(names.length, qtyList.length);
  for (let i = 0; i < count; i += 1) {
    const name = String(names[i] || "").trim().slice(0, 140);
    if (!name) continue;
    const targetQty = Math.max(1, Math.min(1000000, Number.parseInt(qtyList[i], 10) || 1));
    const unit = String(units[i] || "phần").trim().slice(0, 30) || "phần";
    const item = { name, targetQty, unit };
    if (ids[i] && isValidId(ids[i])) {
      item._id = new mongoose.Types.ObjectId(String(ids[i]));
    }
    items.push(item);
  }
  return items;
}

function validateDataImage(dataUrl) {
  if (!dataUrl) return { ok: true, value: "" };
  const trimmed = String(dataUrl).trim();
  const match = trimmed.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
  const byteLength = match ? Buffer.byteLength(match[2], "base64") : 0;
  if (!match || byteLength === 0 || byteLength > 1024 * 1024) {
    return { ok: false, value: "" };
  }
  return { ok: true, value: trimmed };
}

function normalizeSkill(skill) {
  return String(skill || "").trim().toLocaleLowerCase("vi");
}

function computeCandidateMatch(skills, availability, task) {
  const candidateSkills = new Set((skills || []).map(normalizeSkill).filter(Boolean));
  const reqSkills = (task?.requiredSkills || []).map(normalizeSkill).filter(Boolean);
  const prefSkills = (task?.preferredSkills || []).map(normalizeSkill).filter(Boolean);

  let matchedRequired = 0;
  reqSkills.forEach((s) => {
    if (candidateSkills.has(s)) matchedRequired += 1;
  });
  let matchedPreferred = 0;
  prefSkills.forEach((s) => {
    if (candidateSkills.has(s)) matchedPreferred += 1;
  });

  const reqWeight = reqSkills.length ? (matchedRequired / reqSkills.length) * 65 : 50;
  const prefWeight = prefSkills.length ? (matchedPreferred / prefSkills.length) * 20 : 15;
  const availBonus = Array.isArray(availability) && availability.length ? 15 : 5;
  const score = Math.min(100, Math.round(reqWeight + prefWeight + availBonus));

  return {
    score,
    matchedRequired,
    totalRequired: reqSkills.length,
    matchedPreferred,
    totalPreferred: prefSkills.length
  };
}

function computeUnderstaffedTasks(activities, registrations) {
  const counts = new Map();
  registrations.forEach((reg) => {
    if (!["approved", "completed"].includes(reg.status)) return;
    if (!reg.taskId) return;
    const actId = String(reg.activity?._id || reg.activity || "");
    if (!actId) return;
    const key = `${actId}:${String(reg.taskId)}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  });

  const alerts = [];
  activities.forEach((act) => {
    if (act.status !== "open") return;
    (act.tasks || []).forEach((task) => {
      const key = `${String(act._id)}:${String(task._id)}`;
      const assigned = counts.get(key) || 0;
      const missing = Math.max(0, (task.needed || 0) - assigned);
      if (missing > 0) {
        alerts.push({
          activityId: String(act._id),
          activityTitle: act.title,
          taskId: String(task._id),
          taskName: task.name,
          assigned,
          needed: task.needed,
          missing,
          requiredSkills: task.requiredSkills || []
        });
      }
    });
  });
  return alerts;
}

async function recalculateCampaignProgress(campaignId) {
  const campaign = await SupportCampaign.findById(campaignId);
  if (!campaign) return null;

  const confirmed = await Contribution.find({
    campaign: campaignId,
    status: "confirmed"
  }).lean();

  let raisedAmount = 0;
  const itemTotals = new Map();
  confirmed.forEach((c) => {
    if (c.kind === "money") {
      raisedAmount += Number(c.amount) || 0;
    } else if (c.kind === "items" && c.itemName) {
      const key = c.itemName.trim().toLocaleLowerCase("vi");
      itemTotals.set(key, (itemTotals.get(key) || 0) + (Number(c.itemQuantity) || 0));
    }
  });

  campaign.raisedAmount = raisedAmount;
  campaign.neededItems.forEach((item) => {
    const key = item.name.trim().toLocaleLowerCase("vi");
    item.receivedQty = itemTotals.get(key) || 0;
  });
  await campaign.save();
  return campaign;
}

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function buildCsv(headers, rows) {
  const lines = [headers.map(csvCell).join(",")];
  rows.forEach((row) => {
    lines.push(row.map(csvCell).join(","));
  });
  return `\uFEFF${lines.join("\r\n")}`;
}

function formatDateVi(date) {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN");
}

function formatDateInput(date) {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

async function collectOrganizerReportData(organizerId) {
  const [activities, registrations, campaigns, contributions] = await Promise.all([
    Activity.find({ organizer: organizerId }).sort({ createdAt: -1 }).lean(),
    Registration.find({ organizer: organizerId }).populate("activity", "title startDate location").sort({ createdAt: -1 }).lean(),
    SupportCampaign.find({ organizer: organizerId }).sort({ createdAt: -1 }).lean(),
    Contribution.find({ organizer: organizerId }).populate("campaign", "title").sort({ createdAt: -1 }).lean()
  ]);

  const approvedCount = registrations.filter((r) => ["approved", "completed"].includes(r.status)).length;
  const completedCount = registrations.filter((r) => r.status === "completed").length;
  const pendingCount = registrations.filter((r) => r.status === "pending").length;
  const verifiedHours = registrations.reduce((sum, r) => sum + (Number(r.verifiedHours) || 0), 0);
  const certificatesCount = registrations.filter((r) => Boolean(r.certificateCode)).length;

  const totalRaised = campaigns.reduce((sum, c) => sum + (Number(c.raisedAmount) || 0), 0);
  const totalTarget = campaigns.reduce((sum, c) => sum + (Number(c.targetAmount) || 0), 0);
  const totalDisbursed = campaigns.reduce(
    (sum, c) => sum + (c.disbursements || []).reduce((s, d) => s + (Number(d.amount) || 0), 0),
    0
  );
  const confirmedItemsCount = contributions
    .filter((c) => c.kind === "items" && c.status === "confirmed")
    .reduce((sum, c) => sum + (Number(c.itemQuantity) || 0), 0);

  const activityRows = activities.map((act) => {
    const actRegs = registrations.filter((r) => String(r.activity?._id || r.activity) === String(act._id));
    const approved = actRegs.filter((r) => ["approved", "completed"].includes(r.status)).length;
    const completed = actRegs.filter((r) => r.status === "completed").length;
    const hours = actRegs.reduce((sum, r) => sum + (Number(r.verifiedHours) || 0), 0);
    return {
      ...act,
      totalApplicants: actRegs.length,
      approvedCount: approved,
      completedCount: completed,
      verifiedHours: hours
    };
  });

  const campaignRows = campaigns.map((camp) => {
    const campContribs = contributions.filter((c) => String(c.campaign?._id || c.campaign) === String(camp._id));
    const confirmedContribs = campContribs.filter((c) => c.status === "confirmed");
    const disbursed = (camp.disbursements || []).reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const itemsReceived = confirmedContribs
      .filter((c) => c.kind === "items")
      .reduce((s, c) => s + (Number(c.itemQuantity) || 0), 0);
    return {
      ...camp,
      contributionCount: campContribs.length,
      confirmedCount: confirmedContribs.length,
      disbursedAmount: disbursed,
      itemsReceived
    };
  });

  return {
    activities,
    registrations,
    campaigns,
    contributions,
    activityRows,
    campaignRows,
    summary: {
      totalActivities: activities.length,
      openActivities: activities.filter((a) => a.status === "open").length,
      totalRegistrations: registrations.length,
      pendingRegistrations: pendingCount,
      approvedParticipants: approvedCount,
      completedParticipants: completedCount,
      verifiedHours: Math.round(verifiedHours * 10) / 10,
      certificatesCount,
      totalCampaigns: campaigns.length,
      activeCampaigns: campaigns.filter((c) => c.status === "active").length,
      totalRaised,
      totalTarget,
      totalDisbursed,
      confirmedItemsCount
    }
  };
}

module.exports = {
  // =========================================================================
  // 0. TỔNG QUAN BAN TỔ CHỨC
  // =========================================================================
  async dashboard(req, res, next) {
    try {
      const organizerId = req.user._id;
      const [report, notificationCount] = await Promise.all([
        collectOrganizerReportData(organizerId),
        Notification.countDocuments({ recipient: organizerId })
      ]);
      const understaffedAlerts = computeUnderstaffedTasks(report.activities, report.registrations);

      return renderDashboard(res, "organizer", {
        title: "Không gian tổ chức",
        view: "pages/organizer-dashboard"
      }, {
        accountName: req.user.name,
        accountOrganization: req.user.organizationName,
        summary: report.summary,
        notificationCount,
        recentActivities: report.activityRows.slice(0, 4),
        recentCampaigns: report.campaignRows.slice(0, 3),
        understaffedAlerts: understaffedAlerts.slice(0, 4),
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 1. TỔ CHỨC & ĐIỀU PHỐI HOẠT ĐỘNG
  // =========================================================================
  async activitiesPage(req, res, next) {
    try {
      const organizerId = req.user._id;
      const statusFilter = ["open", "closed", "completed"].includes(req.query.status) ? req.query.status : "";
      const query = String(req.query.q || "").trim().slice(0, 100);
      const editId = isValidId(req.query.edit) ? req.query.edit : "";

      const filter = { organizer: organizerId };
      if (statusFilter) filter.status = statusFilter;
      if (query) {
        const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
        filter.$or = [{ title: regex }, { location: regex }, { category: regex }];
      }

      const [activities, registrations, editingActivity] = await Promise.all([
        Activity.find(filter).sort({ createdAt: -1 }).lean(),
        Registration.find({ organizer: organizerId }).select("activity taskId status").lean(),
        editId ? Activity.findOne({ _id: editId, organizer: organizerId }).lean() : Promise.resolve(null)
      ]);

      const regStatsByActivity = new Map();
      const regStatsByTask = new Map();
      registrations.forEach((reg) => {
        const actKey = String(reg.activity);
        const cur = regStatsByActivity.get(actKey) || { pending: 0, approved: 0, completed: 0 };
        if (reg.status === "pending") cur.pending += 1;
        if (reg.status === "approved") cur.approved += 1;
        if (reg.status === "completed") cur.completed += 1;
        regStatsByActivity.set(actKey, cur);

        if (reg.taskId && ["approved", "completed"].includes(reg.status)) {
          const tKey = `${actKey}:${String(reg.taskId)}`;
          regStatsByTask.set(tKey, (regStatsByTask.get(tKey) || 0) + 1);
        }
      });

      const enrichedActivities = activities.map((act) => {
        const st = regStatsByActivity.get(String(act._id)) || { pending: 0, approved: 0, completed: 0 };
        return {
          ...act,
          stats: { ...st, filled: st.approved + st.completed },
          tasks: (act.tasks || []).map((t) => ({
            ...t,
            filled: regStatsByTask.get(`${String(act._id)}:${String(t._id)}`) || 0
          }))
        };
      });

      return renderDashboard(res, "organizer", {
        title: "Tổ chức & Điều phối hoạt động",
        view: "pages/organizer-activities"
      }, {
        ...readFlash(req),
        activities: enrichedActivities,
        editingActivity,
        categories: CATEGORIES,
        query,
        statusFilter,
        showCreateForm: req.query.new === "1" || Boolean(editingActivity),
        formatDateVi,
        formatDateInput
      });
    } catch (error) {
      next(error);
    }
  },

  async createActivity(req, res, next) {
    try {
      const blockMsg = getOrganizerBlockMessage(req.user);
      if (blockMsg) {
        return redirectWithFlash(res, paths.organizer.activities, "error", blockMsg);
      }
      const title = String(req.body.title || "").trim().slice(0, 160);
      const description = String(req.body.description || "").trim().slice(0, 2000);
      const category = CATEGORIES.includes(req.body.category) ? req.body.category : "An sinh xã hội";
      const location = String(req.body.location || "").trim().slice(0, 200);
      const startDate = parseDateInput(req.body.startDate);
      const endDate = parseDateInput(req.body.endDate, startDate);
      const timeRange = String(req.body.timeRange || "").trim().slice(0, 60);
      const tasks = parseTasksFromBody(req.body);
      const taskSum = tasks.reduce((s, t) => s + t.needed, 0);
      const totalNeeded = Math.max(
        1,
        Math.min(10000, Number.parseInt(req.body.totalNeeded, 10) || taskSum || 10)
      );
      const coverCheck = validateDataImage(req.body.coverImage);

      if (!title || !location || !startDate) {
        return redirectWithFlash(res, `${paths.organizer.activities}?new=1`, "error", "Vui lòng nhập đầy đủ tên hoạt động, địa điểm và ngày bắt đầu.");
      }
      if (endDate && endDate < startDate) {
        return redirectWithFlash(res, `${paths.organizer.activities}?new=1`, "error", "Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
      }
      if (!coverCheck.ok) {
        return redirectWithFlash(res, `${paths.organizer.activities}?new=1`, "error", "Hình ảnh hoạt động không hợp lệ (hỗ trợ PNG, JPG, WEBP, GIF ≤ 1 MB).");
      }

      const finalTasks = tasks.length
        ? tasks
        : [{ name: "Nhiệm vụ tình nguyện chung", needed: totalNeeded, requiredSkills: [], preferredSkills: [] }];

      const createdActivity = await Activity.create({
        organizer: req.user._id,
        title,
        description,
        coverImage: coverCheck.value,
        category,
        location,
        startDate,
        endDate,
        timeRange,
        totalNeeded: Math.max(totalNeeded, finalTasks.reduce((s, t) => s + t.needed, 0)),
        tasks: finalTasks,
        status: "open"
      });

      await recordAudit({
        actor: req.user,
        action: "organizer_activity_created",
        targetType: "activity",
        targetId: createdActivity._id,
        targetLabel: title,
        details: `Địa điểm: ${location} · Tuyển ${createdActivity.totalNeeded} TNV`
      });

      return redirectWithFlash(res, paths.organizer.activities, "success", `Đã tạo hoạt động "${title}".`);
    } catch (error) {
      next(error);
    }
  },

  async updateActivity(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Mã hoạt động không hợp lệ.");
      }

      const activity = await Activity.findOne({ _id: id, organizer: req.user._id });
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Không tìm thấy hoạt động cần chỉnh sửa.");
      }

      const title = String(req.body.title || "").trim().slice(0, 160);
      const description = String(req.body.description || "").trim().slice(0, 2000);
      const category = CATEGORIES.includes(req.body.category) ? req.body.category : activity.category;
      const location = String(req.body.location || "").trim().slice(0, 200);
      const startDate = parseDateInput(req.body.startDate, activity.startDate);
      const endDate = parseDateInput(req.body.endDate, startDate);
      const timeRange = String(req.body.timeRange || "").trim().slice(0, 60);
      const tasks = parseTasksFromBody(req.body);
      const hasCoverField = typeof req.body.coverImage === "string";
      const coverCheck = hasCoverField ? validateDataImage(req.body.coverImage) : { ok: true, value: activity.coverImage || "" };

      if (!title || !location || !startDate) {
        return redirectWithFlash(res, `${paths.organizer.activities}?edit=${id}`, "error", "Vui lòng nhập đầy đủ tên hoạt động, địa điểm và ngày bắt đầu.");
      }
      if (endDate && endDate < startDate) {
        return redirectWithFlash(res, `${paths.organizer.activities}?edit=${id}`, "error", "Ngày kết thúc không được nhỏ hơn ngày bắt đầu.");
      }
      if (!coverCheck.ok) {
        return redirectWithFlash(res, `${paths.organizer.activities}?edit=${id}`, "error", "Hình ảnh hoạt động không hợp lệ (hỗ trợ PNG, JPG, WEBP, GIF ≤ 1 MB).");
      }

      const finalTasks = tasks.length ? tasks : activity.tasks;
      const taskSum = finalTasks.reduce((s, t) => s + (Number(t.needed) || 0), 0);
      const totalNeeded = Math.max(
        1,
        Math.min(10000, Number.parseInt(req.body.totalNeeded, 10) || taskSum || activity.totalNeeded)
      );

      activity.title = title;
      activity.description = description;
      if (hasCoverField) activity.coverImage = coverCheck.value;
      activity.category = category;
      activity.location = location;
      activity.startDate = startDate;
      activity.endDate = endDate;
      activity.timeRange = timeRange;
      activity.totalNeeded = Math.max(totalNeeded, taskSum);
      activity.tasks = finalTasks;
      await activity.save();

      // Sync task names on existing registrations if task title was edited
      for (const task of activity.tasks) {
        await Registration.updateMany(
          { activity: activity._id, taskId: task._id },
          { $set: { taskName: task.name } }
        );
      }

      return redirectWithFlash(res, paths.organizer.activities, "success", `Đã cập nhật hoạt động "${title}".`);
    } catch (error) {
      next(error);
    }
  },

  async updateActivityStatus(req, res, next) {
    try {
      const { id } = req.params;
      const status = ["open", "closed", "completed"].includes(req.body.status) ? req.body.status : null;
      if (!isValidId(id) || !status) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Yêu cầu thay đổi trạng thái không hợp lệ.");
      }

      const updated = await Activity.findOneAndUpdate(
        { _id: id, organizer: req.user._id },
        { $set: { status } },
        { new: true }
      );
      if (!updated) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Không tìm thấy hoạt động.");
      }

      const label = status === "open" ? "mở đăng ký" : status === "closed" ? "đóng đăng ký" : "hoàn thành";
      return redirectWithFlash(res, paths.organizer.activities, "success", `Đã chuyển hoạt động "${updated.title}" sang trạng thái ${label}.`);
    } catch (error) {
      next(error);
    }
  },

  async deleteActivity(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Mã hoạt động không hợp lệ.");
      }

      const deleted = await Activity.findOneAndDelete({ _id: id, organizer: req.user._id });
      if (!deleted) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Không tìm thấy hoạt động cần xóa.");
      }
      await Registration.deleteMany({ activity: id, organizer: req.user._id });
      return redirectWithFlash(res, paths.organizer.activities, "success", `Đã xóa hoạt động "${deleted.title}".`);
    } catch (error) {
      next(error);
    }
  },

  async notifyActivityVolunteers(req, res, next) {
    try {
      const { id } = req.params;
      const title = String(req.body.title || "Thông báo từ ban tổ chức").trim().slice(0, 120);
      const message = String(req.body.message || "").trim().slice(0, 500);
      if (!isValidId(id) || !message) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Vui lòng nhập nội dung thông báo gửi tình nguyện viên.");
      }

      const activity = await Activity.findOne({ _id: id, organizer: req.user._id });
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.activities, "error", "Không tìm thấy hoạt động.");
      }

      const regs = await Registration.find({
        activity: activity._id,
        organizer: req.user._id,
        status: { $in: ["pending", "approved"] }
      }).select("volunteer").lean();

      const recipientIds = [...new Set(regs.map((r) => (r.volunteer ? String(r.volunteer) : null)).filter(Boolean))];
      if (recipientIds.length) {
        await Notification.insertMany(
          recipientIds.map((recipient) => ({
            recipient,
            sender: req.user._id,
            activity: activity._id,
            type: "activity_update",
            title: `[${activity.title}] ${title}`,
            message
          }))
        );
      }

      activity.announcements.unshift({
        title,
        message,
        recipientCount: regs.length,
        sentAt: new Date()
      });
      await activity.save();

      return redirectWithFlash(
        res,
        paths.organizer.activities,
        "success",
        `Đã gửi thông báo "${title}" tới ${regs.length} tình nguyện viên của hoạt động (${recipientIds.length} thông báo hệ thống).`
      );
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 2. XÉT DUYỆT & PHÂN CÔNG
  // =========================================================================
  async assignmentsPage(req, res, next) {
    try {
      const organizerId = req.user._id;
      const selectedActivityId = isValidId(req.query.activityId) ? req.query.activityId : "";
      const statusFilter = ["pending", "approved", "rejected", "cancelled", "completed"].includes(req.query.status)
        ? req.query.status
        : "";

      const [activities, allRegistrations, volunteerUsers] = await Promise.all([
        Activity.find({ organizer: organizerId }).sort({ createdAt: -1 }).lean(),
        Registration.find({ organizer: organizerId })
          .populate("activity", "title location startDate tasks status")
          .sort({ createdAt: -1 })
          .lean(),
        User.find({ role: "volunteer" })
          .select("name email phone skills availability region volunteerProfile")
          .sort({ createdAt: -1 })
          .limit(50)
          .lean()
      ]);

      const normalizedVolunteers = volunteerUsers.map((vol) => {
        const vp = vol.volunteerProfile || {};
        const skills = [...new Set([...(vol.skills || []), ...(vp.skills || [])].filter(Boolean))];
        const availability = [...new Set([...(vol.availability || []), ...(vp.availability || [])].filter(Boolean))];
        const region = vp.region || vol.region || "";
        return { ...vol, skills, availability, region };
      });

      const understaffedAlerts = computeUnderstaffedTasks(activities, allRegistrations);

      const filteredRegistrations = allRegistrations.filter((reg) => {
        const actId = String(reg.activity?._id || reg.activity || "");
        if (selectedActivityId && actId !== selectedActivityId) return false;
        if (statusFilter && reg.status !== statusFilter) return false;
        return true;
      });

      const enrichedRegistrations = filteredRegistrations.map((reg) => {
        const actTasks = reg.activity?.tasks || [];
        const assignedTask = actTasks.find((t) => String(t._id) === String(reg.taskId)) || actTasks[0] || null;
        const match = computeCandidateMatch(reg.skills, reg.availability, assignedTask);
        return { ...reg, match };
      });

      // Suggest top matching volunteers for the selected or first open activity's understaffed task
      const focusActivity =
        activities.find((a) => String(a._id) === selectedActivityId) ||
        activities.find((a) => a.status === "open") ||
        activities[0] ||
        null;

      const suggestions = [];
      if (focusActivity) {
        const registeredVolunteerIds = new Set(
          allRegistrations
            .filter(
              (r) =>
                String(r.activity?._id || r.activity) === String(focusActivity._id) &&
                r.volunteer &&
                r.status !== "cancelled"
            )
            .map((r) => String(r.volunteer))
        );
        const focusTask = (focusActivity.tasks || [])[0] || null;
        normalizedVolunteers.forEach((vol) => {
          if (registeredVolunteerIds.has(String(vol._id))) return;
          const match = computeCandidateMatch(vol.skills, vol.availability, focusTask);
          suggestions.push({
            volunteer: vol,
            match,
            recommendedTask: focusTask
          });
        });
        suggestions.sort((a, b) => b.match.score - a.match.score);
      }

      return renderDashboard(res, "organizer", {
        title: "Xét duyệt & Phân công",
        view: "pages/organizer-assignments"
      }, {
        ...readFlash(req),
        activities,
        registrations: enrichedRegistrations,
        understaffedAlerts,
        suggestions: suggestions.slice(0, 6),
        volunteerUsers: normalizedVolunteers,
        focusActivity,
        selectedActivityId,
        statusFilter,
        standardTasks: STANDARD_TASKS,
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  async addAssignment(req, res, next) {
    try {
      const organizerId = req.user._id;
      const activityId = req.body.activityId;
      const taskId = req.body.taskId;
      const volunteerId = isValidId(req.body.volunteerId) ? req.body.volunteerId : null;
      const status = ["pending", "approved"].includes(req.body.status) ? req.body.status : "pending";

      if (!isValidId(activityId)) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Vui lòng chọn hoạt động hợp lệ.");
      }

      const activity = await Activity.findOne({ _id: activityId, organizer: organizerId });
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Không tìm thấy hoạt động.");
      }

      let applicantName = String(req.body.applicantName || "").trim().slice(0, 120);
      let applicantEmail = String(req.body.applicantEmail || "").trim().toLowerCase().slice(0, 120);
      let applicantPhone = String(req.body.applicantPhone || "").trim().slice(0, 30);
      let skills = parseList(req.body.skills);
      let availability = parseList(req.body.availability);
      let linkedVolunteer = null;

      if (volunteerId) {
        const volUser = await User.findOne({ _id: volunteerId, role: "volunteer" }).lean();
        if (volUser) {
          const vp = volUser.volunteerProfile || {};
          const mergedSkills = [...new Set([...(volUser.skills || []), ...(vp.skills || [])].filter(Boolean))];
          const mergedAvailability = [...new Set([...(volUser.availability || []), ...(vp.availability || [])].filter(Boolean))];
          linkedVolunteer = volUser._id;
          applicantName = applicantName || volUser.name;
          applicantEmail = applicantEmail || volUser.email;
          applicantPhone = applicantPhone || volUser.phone || "";
          if (!skills.length && mergedSkills.length) skills = mergedSkills;
          if (!availability.length && mergedAvailability.length) availability = mergedAvailability;
        }
      }

      if (!applicantName) {
        return redirectWithFlash(res, `${paths.organizer.assignments}?activityId=${activityId}`, "error", "Vui lòng chọn tài khoản tình nguyện viên hoặc nhập họ tên ứng viên.");
      }

      const chosenTask =
        activity.tasks.find((t) => String(t._id) === String(taskId)) || activity.tasks[0] || null;

      await Registration.create({
        activity: activity._id,
        organizer: organizerId,
        volunteer: linkedVolunteer,
        applicantName,
        applicantEmail,
        applicantPhone,
        skills,
        availability,
        taskId: chosenTask ? chosenTask._id : null,
        taskName: chosenTask ? chosenTask.name : "Nhiệm vụ chung",
        status,
        note: String(req.body.note || "").trim().slice(0, 300)
      });

      if (linkedVolunteer && status === "approved") {
        await Notification.create({
          recipient: linkedVolunteer,
          sender: req.user._id,
          activity: activity._id,
          type: "assignment",
          title: `Phân công nhiệm vụ · ${activity.title}`,
          message: `Bạn đã được phân công nhiệm vụ "${chosenTask ? chosenTask.name : "Nhiệm vụ chung"}" trong hoạt động "${activity.title}".`
        }).catch(() => {});
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.assignments}?activityId=${activityId}`,
        "success",
        `Đã thêm ứng viên "${applicantName}" vào hoạt động "${activity.title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async decideRegistration(req, res, next) {
    try {
      const { id } = req.params;
      const decision = ["approved", "rejected", "pending"].includes(req.body.status) ? req.body.status : null;
      if (!isValidId(id) || !decision) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Yêu cầu xét duyệt không hợp lệ.");
      }

      const reg = await Registration.findOne({ _id: id, organizer: req.user._id }).populate("activity", "title");
      if (!reg) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Không tìm thấy hồ sơ đăng ký.");
      }

      reg.status = decision;
      await reg.save();

      if (reg.volunteer && (decision === "approved" || decision === "rejected")) {
        const msg =
          decision === "approved"
            ? `Hồ sơ đăng ký hoạt động "${reg.activity?.title || ""}" của bạn đã được duyệt (${reg.taskName || "Nhiệm vụ chung"}).`
            : `Hồ sơ đăng ký hoạt động "${reg.activity?.title || ""}" của bạn chưa được duyệt lần này.`;
        await Notification.create({
          recipient: reg.volunteer,
          sender: req.user._id,
          activity: reg.activity?._id || reg.activity,
          type: "registration_status",
          title: decision === "approved" ? "Đăng ký hoạt động đã được duyệt" : "Cập nhật kết quả đăng ký",
          message: msg
        }).catch(() => {});
      }

      const label = decision === "approved" ? "duyệt" : decision === "rejected" ? "từ chối" : "đưa về chờ duyệt";
      return redirectWithFlash(res, paths.organizer.assignments, "success", `Đã ${label} ứng viên "${reg.applicantName}".`);
    } catch (error) {
      next(error);
    }
  },

  async assignTask(req, res, next) {
    try {
      const { id } = req.params;
      const rawTaskId = String(req.body.taskId || "").trim();
      const isPreset = rawTaskId.startsWith("preset:");
      if (!isValidId(id) || (!isValidId(rawTaskId) && !isPreset)) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Thông tin phân công đầu việc không hợp lệ.");
      }

      const reg = await Registration.findOne({ _id: id, organizer: req.user._id });
      if (!reg) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Không tìm thấy hồ sơ đăng ký.");
      }

      const activity = await Activity.findOne({ _id: reg.activity, organizer: req.user._id });
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Không tìm thấy hoạt động liên quan.");
      }

      let task = null;
      if (isPreset) {
        const presetName = rawTaskId.slice("preset:".length).trim().slice(0, 140);
        if (!presetName || !STANDARD_TASKS.includes(presetName)) {
          return redirectWithFlash(res, paths.organizer.assignments, "error", "Đầu việc chọn không hợp lệ.");
        }
        task = activity.tasks.find((t) => String(t.name || "").trim().toLowerCase() === presetName.toLowerCase());
        if (!task) {
          activity.tasks.push({ name: presetName, needed: 5, requiredSkills: [], preferredSkills: [] });
          await activity.save();
          task = activity.tasks[activity.tasks.length - 1];
        }
      } else {
        task = activity.tasks.find((t) => String(t._id) === rawTaskId);
      }

      if (!task) {
        return redirectWithFlash(res, paths.organizer.assignments, "error", "Đầu việc không tồn tại trong hoạt động này.");
      }

      reg.taskId = task._id;
      reg.taskName = task.name;
      await reg.save();

      if (reg.volunteer) {
        await Notification.create({
          recipient: reg.volunteer,
          sender: req.user._id,
          activity: activity._id,
          type: "assignment",
          title: `Điều chỉnh đầu việc · ${activity.title}`,
          message: `Phân công của bạn trong "${activity.title}" đã được cập nhật sang đầu việc "${task.name}".`
        }).catch(() => {});
      }

      const backParams = new URLSearchParams();
      if (isValidId(req.body.filterActivityId)) backParams.set("activityId", String(req.body.filterActivityId));
      if (["pending", "approved", "completed", "rejected", "cancelled"].includes(req.body.filterStatus)) {
        backParams.set("status", req.body.filterStatus);
      }
      const backUrl = backParams.toString()
        ? `${paths.organizer.assignments}?${backParams.toString()}`
        : paths.organizer.assignments;

      return redirectWithFlash(res, backUrl, "success", `Đã điều chỉnh phân công cho "${reg.applicantName}" → "${task.name}".`);
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 3. ĐIỂM DANH & NGHIỆM THU HOẠT ĐỘNG
  // =========================================================================
  async attendancePage(req, res, next) {
    try {
      const organizerId = req.user._id;
      const activities = await Activity.find({ organizer: organizerId }).sort({ startDate: -1 }).lean();
      const selectedActivityId = isValidId(req.query.activityId)
        ? req.query.activityId
        : activities[0]
          ? String(activities[0]._id)
          : "";

      const selectedActivity = activities.find((a) => String(a._id) === selectedActivityId) || null;
      const participants = selectedActivity
        ? await Registration.find({
            organizer: organizerId,
            activity: selectedActivity._id,
            status: { $in: ["approved", "completed"] }
          })
            .sort({ createdAt: -1 })
            .lean()
        : [];

      return renderDashboard(res, "organizer", {
        title: "Điểm danh & Nghiệm thu hoạt động",
        view: "pages/organizer-attendance"
      }, {
        ...readFlash(req),
        activities,
        selectedActivity,
        participants,
        badges: BADGES,
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  async attendanceQr(req, res, next) {
    try {
      const { activityId } = req.params;
      if (!isValidId(activityId)) return res.status(404).send("Không tìm thấy mã điểm danh.");

      const activity = await Activity.findOne({ _id: activityId, organizer: req.user._id });
      if (!activity) return res.status(404).send("Không tìm thấy hoạt động.");

      if (!activity.attendanceToken) {
        activity.attendanceToken = crypto.randomBytes(12).toString("hex");
        await activity.save();
      }

      const origin = String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
      const totp = generateCurrentQrTotp(activity.attendanceToken, activity._id);
      const checkinUrl = `${origin}${paths.publicApi.qrAttendance}?a=${encodeURIComponent(String(activity._id))}&t=${encodeURIComponent(totp.token)}`;
      const png = await QRCode.toBuffer(checkinUrl, {
        type: "png",
        width: 360,
        margin: 2,
        errorCorrectionLevel: "M"
      });
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
      res.set("Pragma", "no-cache");
      res.set("Expires", "0");
      return res.send(png);
    } catch (error) {
      next(error);
    }
  },

  async regenerateAttendanceQr(req, res, next) {
    try {
      const { activityId } = req.params;
      if (!isValidId(activityId)) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Mã hoạt động không hợp lệ.");
      }

      const activity = await Activity.findOneAndUpdate(
        { _id: activityId, organizer: req.user._id },
        { $set: { attendanceToken: crypto.randomBytes(12).toString("hex") } },
        { new: true }
      );
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Không tìm thấy hoạt động.");
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.attendance}?activityId=${activityId}`,
        "success",
        `Đã làm mới mã QR điểm danh cho "${activity.title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async sendAttendanceCode(req, res, next) {
    try {
      const { activityId } = req.params;
      if (!isValidId(activityId)) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Mã hoạt động không hợp lệ.");
      }

      const activity = await Activity.findOne({ _id: activityId, organizer: req.user._id });
      if (!activity) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Không tìm thấy hoạt động.");
      }

      const now = new Date();
      const expiresAt = new Date(now.getTime() + 30 * 1000); // 30 giây
      const sessionCode = crypto.randomBytes(5).toString("hex").toUpperCase();

      activity.attendanceSessionCode = sessionCode;
      activity.attendanceSessionSentAt = now;
      activity.attendanceSessionExpiresAt = expiresAt;
      await activity.save();

      const approvedRegs = await Registration.find({
        activity: activity._id,
        organizer: req.user._id,
        status: { $in: ["approved", "completed"] },
        volunteer: { $ne: null }
      })
        .select("volunteer")
        .lean();

      const uniqueRecipientIds = [
        ...new Set(approvedRegs.map((r) => String(r.volunteer)).filter(Boolean))
      ];

      const expiresTimeStr = expiresAt.toLocaleTimeString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
      });

      if (uniqueRecipientIds.length) {
        await Notification.insertMany(
          uniqueRecipientIds.map((recipientId) => ({
            recipient: recipientId,
            sender: req.user._id,
            activity: activity._id,
            type: "attendance_code",
            title: `Mã điểm danh (30 giây) · ${activity.title}`,
            message: `Mã phiên điểm danh 10 ký tự của bạn là: ${sessionCode} (hiệu lực đến ${expiresTimeStr}). Hãy mở mục Lịch tham gia hoặc Chi tiết hoạt động để nhập mã Check-in / Check-out.`,
            attendanceCode: sessionCode,
            expiresAt
          }))
        );
      }

      await recordAudit({
        actor: req.user,
        action: "organizer_attendance_code_sent",
        targetType: "activity",
        targetId: activity._id,
        targetLabel: activity.title,
        details: `Phát mã phiên 10 ký tự ${sessionCode} (30 giây) tới ${uniqueRecipientIds.length} tình nguyện viên`
      });

      const msg = uniqueRecipientIds.length
        ? `Đã gửi mã phiên điểm danh ${sessionCode} (hiệu lực 30 giây) tới thông báo của ${uniqueRecipientIds.length} tình nguyện viên đã duyệt.`
        : `Đã kích hoạt mã phiên điểm danh ${sessionCode} (hiệu lực 30 giây). Hiện chưa có tài khoản tình nguyện viên nào được duyệt để nhận thông báo.`;

      return redirectWithFlash(res, `${paths.organizer.attendance}?activityId=${activityId}`, "success", msg);
    } catch (error) {
      next(error);
    }
  },

  async manualCheckIn(req, res, next) {
    try {
      const { registrationId } = req.params;
      const action = req.body.action === "checkout" ? "checkout" : "checkin";
      if (!isValidId(registrationId)) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Hồ sơ không hợp lệ.");
      }

      const reg = await Registration.findOne({ _id: registrationId, organizer: req.user._id });
      if (!reg) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Không tìm thấy tình nguyện viên.");
      }

      const now = new Date();
      if (action === "checkin") {
        reg.checkedInAt = reg.checkedInAt || now;
        reg.attendanceMode = "manual";
      } else {
        reg.checkedInAt = reg.checkedInAt || now;
        reg.checkedOutAt = now;
        reg.attendanceMode = reg.attendanceMode === "none" ? "manual" : reg.attendanceMode;
        const diffHours = Math.max(0.5, Math.round(((now - reg.checkedInAt) / 3600000) * 10) / 10);
        if (!reg.verifiedHours) reg.verifiedHours = diffHours;
      }
      await reg.save();

      return redirectWithFlash(
        res,
        `${paths.organizer.attendance}?activityId=${reg.activity}`,
        "success",
        action === "checkin"
          ? `Đã ghi nhận check-in cho "${reg.applicantName}".`
          : `Đã ghi nhận check-out cho "${reg.applicantName}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async completeAndCertify(req, res, next) {
    try {
      const { registrationId } = req.params;
      if (!isValidId(registrationId)) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Hồ sơ không hợp lệ.");
      }

      const reg = await Registration.findOne({ _id: registrationId, organizer: req.user._id }).populate("activity", "title tasks");
      if (!reg) {
        return redirectWithFlash(res, paths.organizer.attendance, "error", "Không tìm thấy tình nguyện viên.");
      }

      const verifiedHours = Math.max(0, Math.min(500, Number.parseFloat(req.body.verifiedHours) || 0));
      const ratingNum = Number.parseInt(req.body.rating, 10);
      const rating = ratingNum >= 1 && ratingNum <= 5 ? ratingNum : 5;
      const evaluationNote = String(req.body.evaluationNote || "").trim().slice(0, 300);
      const badge = String(req.body.badge || "").trim().slice(0, 80);
      const issueCertificate = req.body.issueCertificate === "1" || req.body.issueCertificate === "on";

      reg.verifiedHours = Math.round(verifiedHours * 10) / 10;
      reg.rating = rating;
      reg.evaluationNote = evaluationNote;
      reg.badge = badge;
      reg.status = "completed";
      if (!reg.checkedInAt) {
        reg.checkedInAt = new Date();
        reg.attendanceMode = "manual";
      }
      if (!reg.checkedOutAt) {
        reg.checkedOutAt = new Date();
      }
      if (issueCertificate && !reg.certificateCode) {
        const year = new Date().getFullYear();
        const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
        reg.certificateCode = `VC-CERT-${year}-${suffix}`;
        reg.certificateIssuedAt = new Date();
      }
      await reg.save();

      if (reg.volunteer) {
        const taskObj = (reg.activity?.tasks || []).find((t) => String(t._id) === String(reg.taskId));
        const newlyVerifiedSkills = [
          ...new Set([
            ...(taskObj?.requiredSkills || []),
            ...(reg.skills || [])
          ].filter(Boolean))
        ];
        if (newlyVerifiedSkills.length) {
          await User.updateOne(
            { _id: reg.volunteer },
            { $addToSet: { "volunteerProfile.verifiedSkills": { $each: newlyVerifiedSkills } } }
          ).catch(() => {});
        }

        const certMsg = reg.certificateCode ? ` Đã cấp e-Certificate mã ${reg.certificateCode}.` : "";
        const badgeMsg = badge ? ` Huy hiệu: ${badge}.` : "";
        await Notification.create({
          recipient: reg.volunteer,
          sender: req.user._id,
          activity: reg.activity?._id || reg.activity,
          type: "certificate",
          title: `Hoàn thành & nghiệm thu · ${reg.activity?.title || "Hoạt động"}`,
          message: `Bạn đã hoàn thành "${reg.activity?.title || "hoạt động"}" với ${reg.verifiedHours} giờ xác minh (${rating}/5★).${badgeMsg}${certMsg}`
        }).catch(() => {});
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.attendance}?activityId=${reg.activity?._id || reg.activity}`,
        "success",
        `Đã nghiệm thu cho "${reg.applicantName}" (${reg.verifiedHours} giờ${reg.certificateCode ? `, mã chứng nhận ${reg.certificateCode}` : ""}).`
      );
    } catch (error) {
      next(error);
    }
  },

  async viewCertificate(req, res, next) {
    try {
      const { registrationId } = req.params;
      if (!isValidId(registrationId)) return res.status(404).type("text/plain").send("Không tìm thấy chứng nhận.");

      const reg = await Registration.findOne({ _id: registrationId, organizer: req.user._id })
        .populate("activity", "title location startDate endDate")
        .lean();
      if (!reg || !reg.certificateCode) {
        return res.status(404).type("text/plain").send("Chứng nhận điện tử chưa được phát hành cho hồ sơ này.");
      }

      const payload = JSON.stringify({
        type: "V-CONNECT_CERTIFICATE",
        code: reg.certificateCode,
        volunteer: reg.applicantName,
        activity: reg.activity?.title || "",
        hours: reg.verifiedHours,
        issuedAt: reg.certificateIssuedAt || reg.updatedAt
      });
      const qrDataUrl = await QRCode.toDataURL(payload, { width: 260, margin: 1, errorCorrectionLevel: "M" });

      return res.render("dashboard/pages/organizer-certificate", {
        title: `Chứng nhận ${reg.certificateCode}`,
        registration: reg,
        organizerName: req.user.organizationName || req.user.name,
        representativeName: req.user.name,
        qrDataUrl,
        backUrl: `${paths.organizer.attendance}?activityId=${reg.activity ? reg.activity._id : ""}`,
        formatDateVi,
        formatDisplayName
      });
    } catch (error) {
      next(error);
    }
  },

  async certificateQr(req, res, next) {
    try {
      const { registrationId } = req.params;
      if (!isValidId(registrationId)) return res.status(404).send("Không tìm thấy mã xác thực.");

      const reg = await Registration.findOne({ _id: registrationId, organizer: req.user._id })
        .populate("activity", "title")
        .lean();
      if (!reg || !reg.certificateCode) return res.status(404).send("Chưa có chứng nhận.");

      const payload = JSON.stringify({
        type: "V-CONNECT_CERTIFICATE",
        code: reg.certificateCode,
        volunteer: reg.applicantName,
        activity: reg.activity?.title || "",
        hours: reg.verifiedHours,
        issuedAt: reg.certificateIssuedAt
      });
      const png = await QRCode.toBuffer(payload, { type: "png", width: 260, margin: 1, errorCorrectionLevel: "M" });
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "no-store");
      return res.send(png);
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 4. QUẢN LÝ CHIẾN DỊCH TIẾP SỨC
  // =========================================================================
  async supportPage(req, res, next) {
    try {
      const organizerId = req.user._id;
      const editId = isValidId(req.query.edit) ? req.query.edit : "";
      const selectedCampaignId = isValidId(req.query.campaignId) ? req.query.campaignId : "";

      const [campaigns, contributions, editingCampaign, orgAccount] = await Promise.all([
        SupportCampaign.find({ organizer: organizerId }).sort({ createdAt: -1 }).lean(),
        Contribution.find({ organizer: organizerId })
          .populate("campaign", "title")
          .sort({ createdAt: -1 })
          .lean(),
        editId ? SupportCampaign.findOne({ _id: editId, organizer: organizerId }).lean() : Promise.resolve(null),
        User.findById(organizerId).select("sepayApiKey sepayConnectedAt").lean()
      ]);

      const filteredContributions = selectedCampaignId
        ? contributions.filter((c) => String(c.campaign?._id || c.campaign) === selectedCampaignId)
        : contributions;
      const origin = String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
      const sepayApiKey = String(orgAccount?.sepayApiKey || "").trim();
      const sepayConfig = {
        connected: Boolean(sepayApiKey),
        apiKey: sepayApiKey,
        connectedAt: orgAccount?.sepayConnectedAt || null,
        webhookUrl: `${origin}/api/webhooks/sepay/${organizerId}`,
        suggestedKey: `vcon_sepay_${crypto.randomBytes(6).toString("hex")}`
      };

      return renderDashboard(res, "organizer", {
        title: "Quản lý chiến dịch Tiếp sức",
        view: "pages/organizer-support"
      }, {
        ...readFlash(req),
        campaigns,
        contributions: filteredContributions,
        editingCampaign,
        selectedCampaignId,
        vietnamBanks: vietqr.VIETNAM_BANKS,
        defaultTransferNote: vietqr.defaultTransferNote,
        sepayConfig,
        showSepayPanel: req.query.sepay === "1",
        showCreateForm: req.query.new === "1" || Boolean(editingCampaign),
        formatDateVi,
        formatDateInput
      });
    } catch (error) {
      next(error);
    }
  },

  async createSupportCampaign(req, res, next) {
    try {
      const blockMsg = getOrganizerBlockMessage(req.user);
      if (blockMsg) {
        return redirectWithFlash(res, paths.organizer.support, "error", blockMsg);
      }
      const title = String(req.body.title || "").trim().slice(0, 160);
      const description = String(req.body.description || "").trim().slice(0, 2000);
      const situation = String(req.body.situation || "").trim().slice(0, 1000);
      const supportType = ["both", "money", "items"].includes(req.body.supportType) ? req.body.supportType : "both";
      const targetAmount = Math.max(0, Number.parseInt(req.body.targetAmount, 10) || 0);
      const deadline = parseDateInput(req.body.deadline);
      const bankInput = String(req.body.bankBin || req.body.bankName || "").trim();
      const matchedBank = vietqr.findBank(bankInput);
      const bankBin = matchedBank ? matchedBank.bin : "";
      const bankCode = matchedBank ? matchedBank.code : "";
      const bankName = matchedBank ? matchedBank.shortName : String(req.body.bankName || "").trim().slice(0, 100);
      const accountName = String(req.body.accountName || "").trim().slice(0, 120);
      const accountNumber = vietqr.sanitizeAccountNumber(req.body.accountNumber);
      const receiveAddress = String(req.body.receiveAddress || "").trim().slice(0, 220);
      const neededItems = parseNeededItemsFromBody(req.body);
      const coverCheck = validateDataImage(req.body.coverImage);
      if (!coverCheck.ok) {
        return redirectWithFlash(res, `${paths.organizer.support}?new=1`, "error", "Ảnh bìa chiến dịch không hợp lệ hoặc vượt quá 1MB.");
      }

      if (!title || !deadline) {
        return redirectWithFlash(res, `${paths.organizer.support}?new=1`, "error", "Vui lòng nhập tên chiến dịch và thời hạn tiếp nhận.");
      }
      if (supportType !== "items" && (accountNumber || bankInput) && (!bankBin || accountNumber.length < 6)) {
        return redirectWithFlash(res, `${paths.organizer.support}?new=1`, "error", "Vui lòng chọn đúng ngân hàng Việt Nam và nhập số tài khoản hợp lệ (tối thiểu 6 ký tự) để tạo mã VietQR thật.");
      }

      const createdCampaign = await SupportCampaign.create({
        organizer: req.user._id,
        title,
        coverImage: coverCheck.value,
        description,
        situation,
        supportType,
        targetAmount,
        deadline,
        bankBin,
        bankCode,
        bankName,
        accountName,
        accountNumber,
        receiveAddress,
        neededItems,
        status: "active"
      });

      await recordAudit({
        actor: req.user,
        action: "organizer_campaign_created",
        targetType: "campaign",
        targetId: createdCampaign._id,
        targetLabel: title,
        details: `Mục tiêu: ${targetAmount.toLocaleString("vi-VN")}đ · Ngân hàng: ${bankName || "Chưa gắn"}`
      });

      return redirectWithFlash(res, paths.organizer.support, "success", `Đã tạo chiến dịch Tiếp sức "${title}".`);
    } catch (error) {
      next(error);
    }
  },

  async updateSupportCampaign(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Mã chiến dịch không hợp lệ.");
      }

      const campaign = await SupportCampaign.findOne({ _id: id, organizer: req.user._id });
      if (!campaign) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy chiến dịch.");
      }

      const title = String(req.body.title || "").trim().slice(0, 160);
      const deadline = parseDateInput(req.body.deadline, campaign.deadline);
      const coverCheck = validateDataImage(req.body.coverImage);
      if (!coverCheck.ok) {
        return redirectWithFlash(res, `${paths.organizer.support}?edit=${id}`, "error", "Ảnh bìa chiến dịch không hợp lệ hoặc vượt quá 1MB.");
      }
      if (!title || !deadline) {
        return redirectWithFlash(res, `${paths.organizer.support}?edit=${id}`, "error", "Vui lòng nhập tên chiến dịch và thời hạn hợp lệ.");
      }

      campaign.title = title;
      if (req.body.coverImage !== undefined) {
        campaign.coverImage = coverCheck.value;
      }
      campaign.description = String(req.body.description || "").trim().slice(0, 2000);
      campaign.situation = String(req.body.situation || "").trim().slice(0, 1000);
      campaign.supportType = ["both", "money", "items"].includes(req.body.supportType)
        ? req.body.supportType
        : campaign.supportType;
      campaign.targetAmount = Math.max(0, Number.parseInt(req.body.targetAmount, 10) || 0);
      campaign.deadline = deadline;
      const bankInput = String(req.body.bankBin || req.body.bankName || "").trim();
      const matchedBank = vietqr.findBank(bankInput);
      const nextAccountNumber = vietqr.sanitizeAccountNumber(req.body.accountNumber);
      if (campaign.supportType !== "items" && (nextAccountNumber || bankInput) && (!matchedBank || nextAccountNumber.length < 6)) {
        return redirectWithFlash(res, `${paths.organizer.support}?edit=${id}`, "error", "Vui lòng chọn đúng ngân hàng Việt Nam và nhập số tài khoản hợp lệ (tối thiểu 6 ký tự) để tạo mã VietQR thật.");
      }
      campaign.bankBin = matchedBank ? matchedBank.bin : "";
      campaign.bankCode = matchedBank ? matchedBank.code : "";
      campaign.bankName = matchedBank ? matchedBank.shortName : String(req.body.bankName || "").trim().slice(0, 100);
      campaign.accountName = String(req.body.accountName || "").trim().slice(0, 120);
      campaign.accountNumber = nextAccountNumber;
      campaign.receiveAddress = String(req.body.receiveAddress || "").trim().slice(0, 220);

      const parsedItems = parseNeededItemsFromBody(req.body);
      if (parsedItems.length) {
        campaign.neededItems = parsedItems;
      }
      await campaign.save();
      await recalculateCampaignProgress(campaign._id);

      return redirectWithFlash(res, paths.organizer.support, "success", `Đã cập nhật chiến dịch "${title}".`);
    } catch (error) {
      next(error);
    }
  },

  async updateSupportStatus(req, res, next) {
    try {
      const { id } = req.params;
      const status = ["active", "ended"].includes(req.body.status) ? req.body.status : null;
      if (!isValidId(id) || !status) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Trạng thái không hợp lệ.");
      }

      const updated = await SupportCampaign.findOneAndUpdate(
        { _id: id, organizer: req.user._id },
        { $set: { status } },
        { new: true }
      );
      if (!updated) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy chiến dịch.");
      }

      return redirectWithFlash(
        res,
        paths.organizer.support,
        "success",
        status === "ended"
          ? `Đã kết thúc chiến dịch "${updated.title}".`
          : `Đã mở lại chiến dịch "${updated.title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async deleteSupportCampaign(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Mã chiến dịch không hợp lệ.");
      }

      const deleted = await SupportCampaign.findOneAndDelete({ _id: id, organizer: req.user._id });
      if (!deleted) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy chiến dịch.");
      }
      await Contribution.deleteMany({ campaign: id, organizer: req.user._id });
      return redirectWithFlash(res, paths.organizer.support, "success", `Đã xóa chiến dịch "${deleted.title}".`);
    } catch (error) {
      next(error);
    }
  },

  async addContribution(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Mã chiến dịch không hợp lệ.");
      }

      const campaign = await SupportCampaign.findOne({ _id: id, organizer: req.user._id });
      if (!campaign) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy chiến dịch.");
      }

      const donorName = String(req.body.donorName || "").trim().slice(0, 120);
      const donorContact = String(req.body.donorContact || "").trim().slice(0, 80);
      const kind = req.body.kind === "items" ? "items" : "money";
      const amount = kind === "money" ? Math.max(0, Number.parseInt(req.body.amount, 10) || 0) : 0;
      const itemName = kind === "items" ? String(req.body.itemName || "").trim().slice(0, 120) : "";
      const itemQuantity = kind === "items" ? Math.max(1, Number.parseInt(req.body.itemQuantity, 10) || 1) : 0;
      const itemUnit = kind === "items" ? String(req.body.itemUnit || "phần").trim().slice(0, 30) : "";
      const deliveryMethod = String(req.body.deliveryMethod || "").trim().slice(0, 100);
      const note = String(req.body.note || "").trim().slice(0, 300);
      const status = req.body.status === "confirmed" ? "confirmed" : "pending";

      if (!donorName || (kind === "money" && amount <= 0) || (kind === "items" && !itemName)) {
        return redirectWithFlash(res, `${paths.organizer.support}?campaignId=${id}`, "error", "Vui lòng nhập tên nhà hảo tâm và số tiền hoặc hiện vật hợp lệ.");
      }

      const year = new Date().getFullYear();
      const receiptCode = status === "confirmed"
        ? `VC-RCP-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`
        : "";

      await Contribution.create({
        campaign: campaign._id,
        organizer: req.user._id,
        donorName,
        donorContact,
        kind,
        amount,
        itemName,
        itemQuantity,
        itemUnit,
        deliveryMethod,
        note,
        status,
        receiptCode,
        confirmedAt: status === "confirmed" ? new Date() : null
      });

      if (status === "confirmed") {
        await recalculateCampaignProgress(campaign._id);
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.support}?campaignId=${id}`,
        "success",
        `Đã ghi nhận đóng góp của "${donorName}" cho chiến dịch "${campaign.title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async confirmContribution(req, res, next) {
    try {
      const { contributionId } = req.params;
      if (!isValidId(contributionId)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Bản ghi đóng góp không hợp lệ.");
      }

      const contribution = await Contribution.findOne({ _id: contributionId, organizer: req.user._id })
        .populate("campaign", "title");
      if (!contribution) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy bản ghi đóng góp.");
      }

      contribution.status = "confirmed";
      contribution.deliveryStatus = "received";
      contribution.confirmedAt = new Date();
      if (req.body && req.body.organizerNote) {
        contribution.organizerNote = String(req.body.organizerNote).trim().slice(0, 300);
      }
      if (!contribution.receiptCode) {
        const year = new Date().getFullYear();
        contribution.receiptCode = `VC-RCP-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      }
      await contribution.save();
      await recalculateCampaignProgress(contribution.campaign?._id || contribution.campaign);

      if (contribution.donor) {
        const detail = contribution.kind === "money"
          ? `${(contribution.amount || 0).toLocaleString("vi-VN")}đ`
          : `${contribution.itemQuantity} ${contribution.itemUnit || "phần"} ${contribution.itemName}`;
        await Notification.create({
          recipient: contribution.donor,
          sender: req.user._id,
          type: "donation_confirmed",
          title: `Đã xác nhận đóng góp · ${contribution.campaign?.title || "Chiến dịch Tiếp sức"}`,
          message: `Ban tổ chức đã xác nhận khoản tiếp sức (${detail}). Mã biên nhận: ${contribution.receiptCode}. Bạn có thể tải biên nhận trong mục Hành trình của tôi.`
        }).catch(() => {});
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.support}?campaignId=${contribution.campaign?._id || contribution.campaign}`,
        "success",
        `Đã xác nhận tiếp nhận đóng góp của "${contribution.donorName}" (mã biên nhận ${contribution.receiptCode}).`
      );
    } catch (error) {
      next(error);
    }
  },

  async rejectContribution(req, res, next) {
    try {
      const { contributionId } = req.params;
      if (!isValidId(contributionId)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Bản ghi đóng góp không hợp lệ.");
      }

      const contribution = await Contribution.findOne({ _id: contributionId, organizer: req.user._id })
        .populate("campaign", "title");
      if (!contribution) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy bản ghi đóng góp.");
      }

      contribution.status = "rejected";
      contribution.deliveryStatus = "rejected";
      if (req.body && req.body.organizerNote) {
        contribution.organizerNote = String(req.body.organizerNote).trim().slice(0, 300);
      }
      await contribution.save();
      await recalculateCampaignProgress(contribution.campaign?._id || contribution.campaign);

      if (contribution.donor) {
        await Notification.create({
          recipient: contribution.donor,
          sender: req.user._id,
          type: "donation_rejected",
          title: `Cập nhật khoản đóng góp · ${contribution.campaign?.title || "Chiến dịch Tiếp sức"}`,
          message: "Ban tổ chức chưa thể xác nhận khoản đóng góp này. Vui lòng kiểm tra lại thông tin chuyển khoản/gửi hiện vật hoặc liên hệ ban tổ chức."
        }).catch(() => {});
      }

      return redirectWithFlash(
        res,
        `${paths.organizer.support}?campaignId=${contribution.campaign?._id || contribution.campaign}`,
        "success",
        `Đã từ chối khoản đóng góp của "${contribution.donorName}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async viewContributionProof(req, res, next) {
    try {
      const { contributionId } = req.params;
      if (!isValidId(contributionId)) {
        return res.status(404).type("text/plain").send("Không tìm thấy ảnh minh chứng.");
      }
      const contribution = await Contribution.findOne({
        _id: contributionId,
        organizer: req.user._id
      })
        .select("proofImage proofImages kind transactionCode")
        .lean();
      const images =
        contribution && Array.isArray(contribution.proofImages) && contribution.proofImages.length
          ? contribution.proofImages.filter(Boolean)
          : contribution && contribution.proofImage
            ? [contribution.proofImage]
            : [];
      const idx = Math.max(0, Number.parseInt(req.query.index, 10) || 0);
      const targetImg = images[idx] || images[0] || "";
      if (!targetImg) {
        return res.status(404).type("text/plain").send("Bản ghi đóng góp này chưa có ảnh đính kèm.");
      }
      const match = String(targetImg).match(/^data:(image\/(?:png|jpe?g|webp));base64,(.+)$/i);
      if (!match) {
        return res.status(400).type("text/plain").send("Định dạng ảnh minh chứng không hợp lệ.");
      }
      const buf = Buffer.from(match[2].replace(/\s+/g, ""), "base64");
      res.setHeader("Content-Type", match[1]);
      res.setHeader("Cache-Control", "private, max-age=300");
      return res.send(buf);
    } catch (error) {
      next(error);
    }
  },

  async bulkDecideContributions(req, res, next) {
    try {
      const action = req.body.bulkAction === "reject" ? "reject" : "confirm";
      const rawIds = toArray(req.body.contributionIds).map((id) => String(id || "").trim()).filter(isValidId);
      const uniqueIds = [...new Set(rawIds)].slice(0, 500);
      if (!uniqueIds.length) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Vui lòng chọn ít nhất 1 khoản đóng góp để xử lý hàng loạt.");
      }

      const items = await Contribution.find({
        _id: { $in: uniqueIds },
        organizer: req.user._id
      }).populate("campaign", "title");

      if (!items.length) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy khoản đóng góp hợp lệ thuộc tổ chức của bạn.");
      }

      const affectedCampaignIds = new Set();
      let updatedCount = 0;

      for (const contribution of items) {
        const campId = String(contribution.campaign?._id || contribution.campaign || "");
        if (action === "confirm") {
          if (contribution.status === "confirmed") continue;
          await confirmContributionRecord(contribution, {
            source: "bulk",
            actor: req.user,
            skipRecalculate: true
          });
          updatedCount += 1;
          if (campId) affectedCampaignIds.add(campId);
        } else {
          if (contribution.status === "confirmed" || contribution.status === "rejected") continue;
          contribution.status = "rejected";
          contribution.deliveryStatus = "rejected";
          await contribution.save();
          updatedCount += 1;
          if (campId) affectedCampaignIds.add(campId);

          if (contribution.donor) {
            await Notification.create({
              recipient: contribution.donor,
              sender: req.user._id,
              type: "donation_rejected",
              title: `Cập nhật khoản đóng góp · ${contribution.campaign?.title || "Chiến dịch Tiếp sức"}`,
              message: "Ban tổ chức chưa thể xác nhận khoản đóng góp này. Vui lòng kiểm tra lại thông tin chuyển khoản/gửi hiện vật hoặc liên hệ ban tổ chức."
            }).catch(() => {});
          }
        }
      }

      for (const campId of affectedCampaignIds) {
        await sharedRecalcCampaign(campId);
      }

      const msg = action === "confirm"
        ? `Đã xác nhận hàng loạt thành công ${updatedCount} khoản đóng góp và tự động cập nhật tiến độ chiến dịch!`
        : `Đã từ chối hàng loạt ${updatedCount} khoản đóng góp.`;
      return redirectWithFlash(res, paths.organizer.support, "success", msg);
    } catch (error) {
      next(error);
    }
  },

  async reconcileStatementCsv(req, res, next) {
    try {
      const csvText = String(req.body.csvContent || "").trim();
      if (!csvText) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Vui lòng chọn tệp sao kê ngân hàng (.csv) trước khi đối soát.");
      }

      const parsedTx = parseStatementCsv(csvText);
      if (!parsedTx.length) {
        return redirectWithFlash(
          res,
          paths.organizer.support,
          "error",
          "Không tìm thấy giao dịch nào chứa mã đối soát VCONxxxxxx hợp lệ trong file sao kê. Hãy kiểm tra định dạng CSV hoặc tải file mẫu."
        );
      }

      const pendingMoney = await Contribution.find({
        organizer: req.user._id,
        kind: "money",
        status: { $in: ["pending", "rejected"] }
      }).populate("campaign", "title");

      const byCode = new Map();
      pendingMoney.forEach((c) => {
        const code = String(c.paymentCode || `VCON${String(c._id).slice(-6).toUpperCase()}`).trim().toUpperCase();
        if (code) byCode.set(code, c);
      });

      const affectedCampaignIds = new Set();
      let matchedCount = 0;
      let amountMismatchCount = 0;

      for (const tx of parsedTx) {
        const target = byCode.get(tx.paymentCode);
        if (!target || target.status === "confirmed") continue;
        if (tx.amount < (Number(target.amount) || 0)) {
          amountMismatchCount += 1;
          continue;
        }
        await confirmContributionRecord(target, {
          source: "statement",
          bankTransactionId: tx.referenceCode,
          actualAmount: tx.amount,
          actor: req.user,
          organizerNote: `Tự động đối soát từ sao kê CSV (dòng ${tx.rowNumber})`,
          skipRecalculate: true
        });
        matchedCount += 1;
        byCode.delete(tx.paymentCode);
        const campId = String(target.campaign?._id || target.campaign || "");
        if (campId) affectedCampaignIds.add(campId);
      }

      for (const campId of affectedCampaignIds) {
        await sharedRecalcCampaign(campId);
      }

      if (matchedCount === 0) {
        const hint = amountMismatchCount > 0
          ? `Có ${amountMismatchCount} giao dịch khớp mã nhưng số tiền nhỏ hơn số tiền đăng ký.`
          : "Các mã trong sao kê đều đã xác nhận trước đó hoặc không khớp khoản chờ duyệt nào.";
        return redirectWithFlash(
          res,
          paths.organizer.support,
          "error",
          `Đã đọc ${parsedTx.length} giao dịch có mã VCON trong sao kê nhưng chưa khớp thêm khoản chờ duyệt nào. ${hint}`
        );
      }

      const extra = amountMismatchCount > 0 ? ` (${amountMismatchCount} giao dịch chưa đủ số tiền bỏ qua)` : "";
      return redirectWithFlash(
        res,
        paths.organizer.support,
        "success",
        `Đối soát sao kê tự động thành công! Đã xác nhận ${matchedCount}/${parsedTx.length} giao dịch và tự động cộng tiến độ quỹ${extra}.`
      );
    } catch (error) {
      next(error);
    }
  },

  async downloadReconcileSampleCsv(req, res, next) {
    try {
      const pendingMoney = await Contribution.find({
        organizer: req.user._id,
        kind: "money",
        status: "pending"
      })
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();

      const today = formatDateVi(new Date());
      const rows = pendingMoney.length
        ? pendingMoney.map((c, idx) => [
            `FT${Date.now().toString().slice(-6)}${idx + 1}`,
            today,
            Number(c.amount) || 50000,
            `CHUYEN KHOAN UNG HO ${c.paymentCode || `VCON${String(c._id).slice(-6).toUpperCase()}`}`
          ])
        : [
            ["FT2612110001", today, 50000, "CHUYEN KHOAN UNG HO VCON1A2B3C"],
            ["FT2612110002", today, 100000, "UNG HO QUY VCON4D5E6F"]
          ];

      const csv = buildCsv(["Ma GD", "Ngay GD", "So tien ghi co", "Noi dung chuyen khoan"], rows);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="sao-ke-doi-soat-vconnect.csv"');
      return res.send(csv);
    } catch (error) {
      next(error);
    }
  },

  async saveSepayConfig(req, res, next) {
    try {
      const redirectBase = req.body.returnTo === "verification"
        ? paths.organizer.verification
        : paths.organizer.support;
      const action = String(req.body.action || "save").trim();
      if (action === "disconnect") {
        await User.findByIdAndUpdate(req.user._id, {
          $set: { sepayApiKey: "", sepayConnectedAt: null }
        });
        await recordAudit({
          actor: req.user,
          action: "organizer_sepay_disconnected",
          targetType: "organization",
          targetId: req.user._id,
          targetLabel: req.user.organizationName || req.user.name,
          details: "Ngắt kết nối Webhook SePay tự động"
        });
        return redirectWithFlash(
          res,
          `${redirectBase}?sepay=1`,
          "success",
          "Đã tắt kết nối tự động SePay. Bạn vẫn có thể nhận tiền qua VietQR và dùng Đối soát sao kê CSV."
        );
      }

      const rawKey = String(req.body.sepayApiKey || "").trim();
      if (rawKey.length < 8 || rawKey.length > 80 || !/^[A-Za-z0-9_-]+$/.test(rawKey)) {
        return redirectWithFlash(
          res,
          `${redirectBase}?sepay=1`,
          "error",
          "API Key SePay phải dài 8–80 ký tự và chỉ gồm chữ cái không dấu, số, dấu gạch dưới (_) hoặc gạch ngang (-)."
        );
      }

      await User.findByIdAndUpdate(req.user._id, {
        $set: { sepayApiKey: rawKey, sepayConnectedAt: new Date() }
      });

      await recordAudit({
        actor: req.user,
        action: "organizer_sepay_connected",
        targetType: "organization",
        targetId: req.user._id,
        targetLabel: req.user.organizationName || req.user.name,
        details: "Kích hoạt Webhook SePay tự động cho tài khoản ngân hàng của tổ chức"
      });

      return redirectWithFlash(
        res,
        `${redirectBase}?sepay=1`,
        "success",
        "Đã lưu & kích hoạt SePay Tự động! Hãy chắc chắn bạn đã dán đúng Webhook URL và API Key này vào my.sepay.vn."
      );
    } catch (error) {
      next(error);
    }
  },

  async addDisbursement(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Mã chiến dịch không hợp lệ.");
      }

      const campaign = await SupportCampaign.findOne({ _id: id, organizer: req.user._id });
      if (!campaign) {
        return redirectWithFlash(res, paths.organizer.support, "error", "Không tìm thấy chiến dịch.");
      }

      const title = String(req.body.title || "").trim().slice(0, 140);
      const amount = Math.max(0, Number.parseInt(req.body.amount, 10) || 0);
      const itemSummary = String(req.body.itemSummary || "").trim().slice(0, 200);
      const note = String(req.body.note || "").trim().slice(0, 500);
      const disbursedAt = parseDateInput(req.body.disbursedAt, new Date());
      const imgCheck = validateDataImage(req.body.evidenceImage);

      if (!title || (!amount && !itemSummary)) {
        return redirectWithFlash(res, `${paths.organizer.support}?campaignId=${id}`, "error", "Vui lòng nhập tiêu đề đợt giải ngân và số tiền hoặc hiện vật phân phát.");
      }
      if (!imgCheck.ok) {
        return redirectWithFlash(res, `${paths.organizer.support}?campaignId=${id}`, "error", "Ảnh chứng từ/hiện trường không hợp lệ (chỉ hỗ trợ PNG, JPG, WEBP, GIF ≤ 1 MB).");
      }

      campaign.disbursements.unshift({
        title,
        amount,
        itemSummary,
        note,
        evidenceImage: imgCheck.value,
        disbursedAt
      });
      await campaign.save();

      return redirectWithFlash(
        res,
        `${paths.organizer.support}?campaignId=${id}`,
        "success",
        `Đã cập nhật đợt giải ngân & sao kê "${title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async supportQr(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) return res.status(404).send("Không tìm thấy chiến dịch.");

      const campaign = await SupportCampaign.findOne({ _id: id, organizer: req.user._id }).lean();
      if (!campaign) return res.status(404).send("Không tìm thấy chiến dịch.");

      const qrData = vietqr.buildVietQrPayload({
        bankBin: campaign.bankBin,
        bankName: campaign.bankName,
        accountNumber: campaign.accountNumber,
        amount: req.query.amount,
        description: req.query.note || vietqr.defaultTransferNote(campaign._id)
      });
      if (!qrData) {
        return res.status(400).type("text/plain").send("Chiến dịch chưa cấu hình đúng ngân hàng và số tài khoản chuẩn VietQR.");
      }

      const png = await QRCode.toBuffer(qrData.payload, {
        type: "png",
        width: 440,
        margin: 4,
        errorCorrectionLevel: "L",
        color: { dark: "#000000", light: "#FFFFFF" }
      });
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "no-store");
      return res.send(png);
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 5B. TẠO & GỬI THÔNG BÁO
  // =========================================================================
  async notificationsPage(req, res, next) {
    try {
      const organizerId = req.user._id;
      const [sent, activities, volunteerUsers] = await Promise.all([
        Notification.find({ sender: organizerId })
          .populate("recipient", "name email organizationName")
          .populate("activity", "title")
          .sort({ createdAt: -1 })
          .limit(40)
          .lean(),
        Activity.find({ organizer: organizerId }).select("title status startDate").sort({ createdAt: -1 }).lean(),
        User.find({ role: "volunteer" }).select("name email").sort({ name: 1 }).limit(100).lean()
      ]);

      return renderDashboard(res, "organizer", {
        title: "Tạo & gửi thông báo",
        view: "pages/organizer-notifications"
      }, {
        ...readFlash(req),
        sent,
        activities,
        volunteerUsers
      });
    } catch (error) {
      next(error);
    }
  },

  async createNotification(req, res, next) {
    try {
      const organizerId = req.user._id;
      const title = String(req.body.title || "").trim().slice(0, 140);
      const message = String(req.body.message || "").trim().slice(0, 800);
      const allowedTypes = ["general", "reminder", "activity_update", "urgent"];
      const type = allowedTypes.includes(req.body.type) ? req.body.type : "general";
      const target = String(req.body.target || "").trim();

      if (!title || !message || !target) {
        return redirectWithFlash(res, paths.organizer.notifications, "error", "Vui lòng nhập đầy đủ tiêu đề, người nhận và nội dung thông báo.");
      }

      let recipientIds = [];
      let linkedActivity = null;

      if (target === "all_my_volunteers") {
        const regs = await Registration.find({
          organizer: organizerId,
          volunteer: { $ne: null },
          status: { $in: ["pending", "approved", "completed"] }
        }).select("volunteer").lean();
        recipientIds = [...new Set(regs.map((r) => String(r.volunteer)))];
      } else if (target.startsWith("activity:")) {
        const activityId = target.slice("activity:".length);
        if (!isValidId(activityId)) {
          return redirectWithFlash(res, paths.organizer.notifications, "error", "Hoạt động được chọn không hợp lệ.");
        }
        const activity = await Activity.findOne({ _id: activityId, organizer: organizerId });
        if (!activity) {
          return redirectWithFlash(res, paths.organizer.notifications, "error", "Không tìm thấy hoạt động.");
        }
        linkedActivity = activity._id;
        const regs = await Registration.find({
          activity: activity._id,
          organizer: organizerId,
          volunteer: { $ne: null },
          status: { $in: ["pending", "approved", "completed"] }
        }).select("volunteer").lean();
        recipientIds = [...new Set(regs.map((r) => String(r.volunteer)))];

        activity.announcements.unshift({
          title,
          message,
          recipientCount: recipientIds.length,
          sentAt: new Date()
        });
        await activity.save();
      } else if (target.startsWith("user:")) {
        const userId = target.slice("user:".length);
        if (!isValidId(userId)) {
          return redirectWithFlash(res, paths.organizer.notifications, "error", "Tài khoản người nhận không hợp lệ.");
        }
        const vol = await User.findOne({ _id: userId, role: "volunteer" }).select("_id").lean();
        if (!vol) {
          return redirectWithFlash(res, paths.organizer.notifications, "error", "Không tìm thấy tài khoản tình nguyện viên.");
        }
        recipientIds = [String(vol._id)];
      } else {
        return redirectWithFlash(res, paths.organizer.notifications, "error", "Nhóm người nhận không hợp lệ.");
      }

      if (!recipientIds.length) {
        return redirectWithFlash(
          res,
          paths.organizer.notifications,
          "error",
          "Chưa có tài khoản tình nguyện viên nào thuộc nhóm nhận này để gửi thông báo."
        );
      }

      await Notification.insertMany(
        recipientIds.map((recipient) => ({
          recipient,
          sender: organizerId,
          activity: linkedActivity,
          type,
          title,
          message
        }))
      );

      return redirectWithFlash(
        res,
        paths.organizer.notifications,
        "success",
        `Đã tạo và gửi thông báo "${title}" tới ${recipientIds.length} tình nguyện viên.`
      );
    } catch (error) {
      next(error);
    }
  },

  async deleteNotification(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.organizer.notifications, "error", "Thông báo không hợp lệ.");
      }
      await Notification.deleteOne({ _id: id, sender: req.user._id });
      return redirectWithFlash(res, paths.organizer.notifications, "success", "Đã xóa thông báo đã gửi.");
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 6. THỐNG KÊ & BÁO CÁO (EXCEL CSV + IN PDF)
  // =========================================================================
  async reportsPage(req, res, next) {
    try {
      const report = await collectOrganizerReportData(req.user._id);
      return renderDashboard(res, "organizer", {
        title: "Thống kê & Báo cáo",
        view: "pages/organizer-reports"
      }, {
        ...readFlash(req),
        summary: report.summary,
        activityRows: report.activityRows,
        campaignRows: report.campaignRows,
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  async exportReportCsv(req, res, next) {
    try {
      const type = String(req.params.type || "");
      const report = await collectOrganizerReportData(req.user._id);
      const stamp = new Date().toISOString().slice(0, 10);

      let filename = `vconnect-${type}-${stamp}.csv`;
      let csv = "";

      if (type === "assignments") {
        filename = `danh-sach-phan-cong-${stamp}.csv`;
        csv = buildCsv(
          ["Hoạt động", "Tình nguyện viên", "Email", "Số điện thoại", "Đầu việc", "Kỹ năng", "Trạng thái", "Ngày đăng ký"],
          report.registrations.map((r) => [
            r.activity?.title || "",
            r.applicantName,
            r.applicantEmail,
            r.applicantPhone,
            r.taskName,
            (r.skills || []).join("; "),
            r.status,
            formatDateVi(r.createdAt)
          ])
        );
      } else if (type === "attendance") {
        filename = `bang-diem-danh-nghiem-thu-${stamp}.csv`;
        csv = buildCsv(
          ["Hoạt động", "Tình nguyện viên", "Đầu việc", "Hình thức", "Giờ check-in", "Giờ check-out", "Giờ xác minh", "Đánh giá (sao)", "Huy hiệu", "Mã chứng nhận", "Nhận xét"],
          report.registrations
            .filter((r) => ["approved", "completed"].includes(r.status))
            .map((r) => [
              r.activity?.title || "",
              r.applicantName,
              r.taskName,
              r.attendanceMode,
              r.checkedInAt ? new Date(r.checkedInAt).toLocaleString("vi-VN") : "",
              r.checkedOutAt ? new Date(r.checkedOutAt).toLocaleString("vi-VN") : "",
              r.verifiedHours,
              r.rating || "",
              r.badge || "",
              r.certificateCode || "",
              r.evaluationNote || ""
            ])
        );
      } else if (type === "donations") {
        filename = `danh-sach-ung-ho-sao-ke-${stamp}.csv`;
        csv = buildCsv(
          ["Chiến dịch", "Nhà hảo tâm", "Liên hệ", "Loại", "Số tiền (VNĐ)", "Hiện vật", "Số lượng", "Đơn vị", "Hình thức", "Trạng thái", "Ghi chú", "Ngày ghi nhận"],
          report.contributions.map((c) => [
            c.campaign?.title || "",
            c.donorName,
            c.donorContact,
            c.kind === "money" ? "Tài chính" : "Hiện vật",
            c.amount || 0,
            c.itemName || "",
            c.itemQuantity || 0,
            c.itemUnit || "",
            c.deliveryMethod || "",
            c.status === "confirmed" ? "Đã xác nhận" : "Chờ xác nhận",
            c.note || "",
            formatDateVi(c.createdAt)
          ])
        );
      } else if (type === "summary") {
        filename = `bao-cao-tong-ket-${stamp}.csv`;
        csv = buildCsv(
          ["Chỉ tiêu", "Giá trị"],
          [
            ["Đơn vị tổ chức", req.user.organizationName || req.user.name],
            ["Tổng số hoạt động", report.summary.totalActivities],
            ["Hoạt động đang mở", report.summary.openActivities],
            ["Tổng lượt đăng ký", report.summary.totalRegistrations],
            ["Tình nguyện viên đã duyệt/hoàn thành", report.summary.approvedParticipants],
            ["Tổng giờ tình nguyện đã xác minh", report.summary.verifiedHours],
            ["Số giấy chứng nhận đã cấp", report.summary.certificatesCount],
            ["Tổng số chiến dịch Tiếp sức", report.summary.totalCampaigns],
            ["Tổng tiền huy động (VNĐ)", report.summary.totalRaised],
            ["Tổng tiền đã giải ngân (VNĐ)", report.summary.totalDisbursed],
            ["Tổng hiện vật đã tiếp nhận", report.summary.confirmedItemsCount]
          ]
        );
      } else {
        return res.status(404).type("text/plain").send("Loại báo cáo không hỗ trợ.");
      }

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.send(csv);
    } catch (error) {
      next(error);
    }
  },

  async printReportPage(req, res, next) {
    try {
      const report = await collectOrganizerReportData(req.user._id);
      return res.render("dashboard/pages/organizer-report-print", {
        title: "Báo cáo tổng kết Ban tổ chức",
        organizerName: req.user.organizationName || req.user.name,
        representativeName: req.user.name,
        generatedAt: new Date().toLocaleString("vi-VN"),
        summary: report.summary,
        activityRows: report.activityRows,
        campaignRows: report.campaignRows,
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 8. XÁC MINH BAN TỔ CHỨC (ORGANIZATION VERIFICATION / KYC - BƯỚC 2)
  // =========================================================================
  async verificationPage(req, res, next) {
    try {
      const [kyc, orgAccount] = await Promise.all([
        OrganizationKyc.findOne({ organizer: req.user._id })
          .select("-documents.dataUrl")
          .lean(),
        User.findById(req.user._id).select("sepayApiKey sepayConnectedAt").lean()
      ]);
      const orgStatus = req.user.organizationStatus || "verified";
      const rejectionReason = (kyc && kyc.rejectionReason) || req.user.kycRejectionReason || "";
      const origin = String(process.env.APP_URL || `${req.protocol}://${req.get("host")}`).replace(/\/+$/, "");
      const sepayApiKey = String(orgAccount?.sepayApiKey || "").trim();
      const sepayConfig = {
        connected: Boolean(sepayApiKey),
        apiKey: sepayApiKey,
        connectedAt: orgAccount?.sepayConnectedAt || null,
        webhookUrl: `${origin}/api/webhooks/sepay/${req.user._id}`,
        suggestedKey: `vcon_sepay_${crypto.randomBytes(6).toString("hex")}`
      };

      return renderDashboard(res, "organizer", {
        title: "Xác minh Ban tổ chức (KYC)",
        view: "pages/organizer-verification"
      }, {
        ...readFlash(req),
        kyc,
        kycTypes: OrganizationKyc.KYC_TYPES,
        orgStatus,
        rejectionReason,
        sepayConfig,
        showSepayPanel: req.query.sepay === "1",
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  async submitVerification(req, res, next) {
    try {
      const body = req.body || {};
      const organizationType = String(body.organizationType || "").trim();
      const typeConfig = OrganizationKyc.KYC_TYPES[organizationType];
      if (!typeConfig) {
        return res.status(400).json({ error: "Vui lòng chọn loại hình tổ chức hợp lệ." });
      }

      const existing = await OrganizationKyc.findOne({ organizer: req.user._id }).lean();
      const existingBySlot = new Map(
        (existing && existing.organizationType === organizationType ? existing.documents || [] : []).map((d) => [d.slot, d])
      );

      const incomingDocs = body.documents && typeof body.documents === "object" ? body.documents : {};
      const finalDocuments = [];

      for (const reqDoc of typeConfig.documents) {
        const uploaded = incomingDocs[reqDoc.slot];
        if (uploaded && uploaded.dataUrl) {
          const parsed = parseKycDataUrl(uploaded.dataUrl, uploaded.fileName);
          if (!parsed.ok) {
            return res.status(400).json({ error: `${reqDoc.label}: ${parsed.error}` });
          }
          finalDocuments.push({
            slot: reqDoc.slot,
            label: reqDoc.label,
            fileName: parsed.fileName,
            mimeType: parsed.mimeType,
            sizeBytes: parsed.sizeBytes,
            dataUrl: parsed.dataUrl
          });
        } else if (existingBySlot.has(reqDoc.slot)) {
          finalDocuments.push(existingBySlot.get(reqDoc.slot));
        } else {
          return res.status(400).json({ error: `Vui lòng tải lên đầy đủ: ${reqDoc.label}.` });
        }
      }

      let socialLink = String(body.socialLink || "").trim().slice(0, 400);
      let nonProfitCommitted = Boolean(body.nonProfitCommitted);

      if (typeConfig.requiresSocialLink) {
        if (socialLink && !/^https?:\/\//i.test(socialLink)) {
          socialLink = `https://${socialLink}`;
        }
        let validSocialUrl = false;
        try {
          const parsedUrl = new URL(socialLink);
          validSocialUrl =
            (parsedUrl.protocol === "http:" || parsedUrl.protocol === "https:") &&
            Boolean(parsedUrl.hostname && parsedUrl.hostname.includes("."));
        } catch {
          validSocialUrl = false;
        }
        if (!validSocialUrl) {
          return res.status(400).json({
            error: "Vui lòng nhập đường dẫn Fanpage hoặc Website hợp lệ (ví dụ: https://facebook.com/ten-nhom)."
          });
        }
      } else {
        socialLink = "";
      }

      if (typeConfig.requiresCommitment && !nonProfitCommitted) {
        return res.status(400).json({
          error: "Vui lòng tích chọn cam kết hoạt động phi lợi nhuận và chịu trách nhiệm pháp lý."
        });
      }

      const now = new Date();
      await OrganizationKyc.findOneAndUpdate(
        { organizer: req.user._id },
        {
          $set: {
            organizer: req.user._id,
            organizationType,
            documents: finalDocuments,
            socialLink,
            nonProfitCommitted,
            status: "pending",
            rejectionReason: "",
            submittedAt: now,
            reviewedAt: null,
            reviewedBy: null
          }
        },
        { upsert: true, new: true, runValidators: true }
      );

      await User.updateOne(
        { _id: req.user._id },
        {
          $set: {
            organizationStatus: "pending",
            organizationType,
            kycRejectionReason: "",
            kycSubmittedAt: now
          }
        }
      );

      await recordAudit({
        actor: req.user,
        action: "organizer_kyc_submitted",
        targetType: "organization",
        targetId: req.user._id,
        targetLabel: req.user.organizationName || req.user.name,
        details: `Nộp hồ sơ KYC loại: ${typeConfig.shortLabel} (${finalDocuments.length} tài liệu)`
      });

      const admins = await User.find({ role: "admin", isActive: { $ne: false } }).select("_id").lean();
      if (admins.length) {
        await Notification.insertMany(
          admins.map((a) => ({
            recipient: a._id,
            sender: req.user._id,
            type: "system",
            title: "Hồ sơ xác minh Ban tổ chức mới",
            message: `${req.user.organizationName || req.user.name} vừa nộp hồ sơ xác minh (${typeConfig.shortLabel}).`
          }))
        ).catch(() => {});
      }

      const redirectUrl = `${paths.organizer.verification}?noticeType=success&notice=${encodeURIComponent("Đã nộp hồ sơ xác minh thành công! Hồ sơ đang ở trạng thái Chờ duyệt.")}`;
      return res.status(200).json({
        ok: true,
        message: "Đã nộp hồ sơ xác minh thành công!",
        redirectUrl
      });
    } catch (error) {
      next(error);
    }
  },

  async viewVerificationFile(req, res, next) {
    try {
      const slot = String(req.params.slot || "").trim();
      const kyc = await OrganizationKyc.findOne({ organizer: req.user._id }).lean();
      const doc = kyc && (kyc.documents || []).find((d) => d.slot === slot);
      if (!doc || !doc.dataUrl) {
        return res.status(404).type("text/plain").send("Không tìm thấy tệp minh chứng.");
      }
      const match = String(doc.dataUrl).match(/^data:([^;]+);base64,(.+)$/);
      if (!match) {
        return res.status(400).type("text/plain").send("Dữ liệu tệp không hợp lệ.");
      }
      const buf = Buffer.from(match[2], "base64");
      res.setHeader("Content-Type", match[1]);
      res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(doc.fileName || "document")}"`);
      res.setHeader("Cache-Control", "private, max-age=300");
      return res.send(buf);
    } catch (error) {
      next(error);
    }
  }
};
