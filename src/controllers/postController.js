const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Activity = require("../models/Activity");
const Contribution = require("../models/Contribution");
const Registration = require("../models/Registration");
const SupportCampaign = require("../models/SupportCampaign");
const User = require("../models/User");
const pageResponse = require("../utils/pageResponse");

const CATEGORY_STYLES = {
  "Môi trường": { gradient: "from-emerald-600 via-teal-600 to-cyan-600", icon: "waves" },
  "Cứu trợ khẩn cấp": { gradient: "from-orange-600 via-amber-600 to-red-600", icon: "life-buoy" },
  "Giáo dục": { gradient: "from-blue-600 via-indigo-600 to-teal-600", icon: "book-open" },
  "Y tế cộng đồng": { gradient: "from-teal-700 via-emerald-600 to-green-600", icon: "stethoscope" },
  "An sinh xã hội": { gradient: "from-amber-600 via-orange-500 to-teal-600", icon: "utensils" }
};

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ""));
}

function formatDateVi(date) {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("vi-VN");
}

function formatDateRange(startDate, endDate, timeRange) {
  const start = formatDateVi(startDate);
  const end = formatDateVi(endDate);
  let text = start;
  if (end && end !== start) text = `${start} - ${end}`;
  if (timeRange) text = text ? `${text} (${timeRange})` : timeRange;
  return text || "Đang cập nhật";
}

function getInitials(name) {
  return (
    String(name || "TC")
      .trim()
      .split(/\s+/)
      .slice(-2)
      .map((part) => part.charAt(0))
      .join("")
      .toUpperCase() || "TC"
  );
}

function safeJsonForHtml(data) {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

module.exports = {
  async index(req, res, next) {
    try {
      const dbReady = mongoose.connection.readyState === 1;
      let rawActivities = [];
      let rawRegs = [];
      let rawCampaigns = [];
      let rawOrganizers = [];
      let allActivitiesByOrg = [];
      let allCampaignsByOrg = [];

      if (dbReady) {
        [rawActivities, rawRegs, rawCampaigns, rawOrganizers, allActivitiesByOrg, allCampaignsByOrg] = await Promise.all([
          Activity.find({ status: "open" })
            .populate("organizer", "name organizationName avatar")
            .sort({ createdAt: -1 })
            .lean(),
          Registration.find({ status: { $in: ["approved", "completed"] } })
            .select("activity taskId")
            .lean(),
          SupportCampaign.find({ status: "active" })
            .populate("organizer", "name organizationName avatar")
            .sort({ createdAt: -1 })
            .lean(),
          User.find({ role: "organizer" })
            .select("name organizationName region avatar createdAt")
            .sort({ createdAt: -1 })
            .limit(8)
            .lean(),
          Activity.aggregate([{ $group: { _id: "$organizer", count: { $sum: 1 } } }]),
          SupportCampaign.aggregate([{ $group: { _id: "$organizer", count: { $sum: 1 } } }])
        ]);
      }

      const filledByActivity = new Map();
      const filledByTask = new Map();
      rawRegs.forEach((reg) => {
        const actId = String(reg.activity);
        filledByActivity.set(actId, (filledByActivity.get(actId) || 0) + 1);
        if (reg.taskId) {
          const tKey = `${actId}:${String(reg.taskId)}`;
          filledByTask.set(tKey, (filledByTask.get(tKey) || 0) + 1);
        }
      });

      const activities = rawActivities.map((act) => {
        const actId = String(act._id);
        const filled = filledByActivity.get(actId) || 0;
        const needed = Math.max(1, Number(act.totalNeeded) || 1);
        const style = CATEGORY_STYLES[act.category] || CATEGORY_STYLES["An sinh xã hội"];
        const isUrgent = act.category === "Cứu trợ khẩn cấp" || filled < needed * 0.5;
        const skillSet = new Set();
        const tasks = (act.tasks || []).map((t) => {
          (t.requiredSkills || []).forEach((s) => skillSet.add(s));
          (t.preferredSkills || []).forEach((s) => skillSet.add(s));
          return {
            id: String(t._id),
            name: t.name,
            needed: t.needed || 1,
            filled: filledByTask.get(`${actId}:${String(t._id)}`) || 0,
            reqSkill: (t.requiredSkills || []).join(", ") || "Không yêu cầu bắt buộc"
          };
        });

        return {
          id: actId,
          title: act.title,
          orgName: act.organizer?.organizationName || act.organizer?.name || "Ban tổ chức V-CONNECT",
          location: act.location,
          category: act.category,
          date: formatDateRange(act.startDate, act.endDate, act.timeRange),
          statusLabel: act.category === "Cứu trợ khẩn cấp" ? "Gấp - Cần hỗ trợ" : "Đang mở đăng ký",
          isUrgent,
          gradient: style.gradient,
          icon: style.icon,
          coverImage: act.coverImage || "",
          skills: [...skillSet].slice(0, 5),
          filled,
          needed,
          description: act.description || "Hoạt động tình nguyện cộng đồng do Ban tổ chức trên V-CONNECT điều phối.",
          tasks
        };
      });

      const now = Date.now();
      const fundraising = rawCampaigns.map((camp) => {
        const deadlineMs = camp.deadline ? new Date(camp.deadline).getTime() : now;
        const daysLeft = Math.max(0, Math.ceil((deadlineMs - now) / 86400000));
        return {
          id: String(camp._id),
          title: camp.title,
          orgName: camp.organizer?.organizationName || camp.organizer?.name || "Ban tổ chức V-CONNECT",
          supportType: camp.supportType || "both",
          daysLeft,
          isUrgent: daysLeft <= 7,
          raised: Number(camp.raisedAmount) || 0,
          target: Number(camp.targetAmount) || 0,
          bankName: camp.bankName || "",
          accountName: camp.accountName || "",
          accountNumber: camp.accountNumber || "",
          receiveAddress: camp.receiveAddress || "",
          items: (camp.neededItems || []).map((it) => ({
            name: it.name,
            current: Number(it.receivedQty) || 0,
            target: Number(it.targetQty) || 1,
            unit: it.unit || "phần"
          })),
          description: camp.description || "Chiến dịch Tiếp sức cộng đồng trên hệ thống V-CONNECT."
        };
      });

      const actCountMap = new Map(allActivitiesByOrg.map((x) => [String(x._id), x.count]));
      const campCountMap = new Map(allCampaignsByOrg.map((x) => [String(x._id), x.count]));
      const organizations = rawOrganizers.map((org) => {
        const displayName = org.organizationName || org.name;
        const orgId = String(org._id);
        return {
          id: orgId,
          name: displayName,
          representative: org.name,
          initials: getInitials(displayName),
          avatar: org.avatar || "",
          region: org.region || "Việt Nam",
          activityCount: actCountMap.get(orgId) || 0,
          campaignCount: campCountMap.get(orgId) || 0
        };
      });

      const locations = [...new Set(activities.map((a) => a.location).filter(Boolean))];

      return res.render("posts/index", {
        title: "Trang chủ V-CONNECT",
        user: req.user || null,
        locations,
        organizations,
        homeDataJson: safeJsonForHtml({ activities, fundraising })
      });
    } catch (error) {
      return next(error);
    }
  },

  async publicRegisterActivity(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return res.status(400).json({ success: false, message: "Hoạt động không hợp lệ." });
      }

      const activity = await Activity.findOne({ _id: id, status: "open" });
      if (!activity) {
        return res.status(404).json({ success: false, message: "Hoạt động không tồn tại hoặc đã đóng đăng ký." });
      }

      const applicantName = String(req.body.applicantName || (req.user ? req.user.name : "") || "").trim().slice(0, 120);
      const applicantPhone = String(req.body.applicantPhone || (req.user ? req.user.phone : "") || "").trim().slice(0, 30);
      const applicantEmail = String(req.body.applicantEmail || (req.user ? req.user.email : "") || "").trim().toLowerCase().slice(0, 120);
      const taskId = req.body.taskId;

      if (!applicantName || !applicantPhone) {
        return res.status(400).json({ success: false, message: "Vui lòng nhập đầy đủ họ tên và số điện thoại liên hệ." });
      }

      const chosenTask =
        activity.tasks.find((t) => String(t._id) === String(taskId)) || activity.tasks[0] || null;

      await Registration.create({
        activity: activity._id,
        organizer: activity.organizer,
        volunteer: req.user && req.user.role === "volunteer" ? req.user._id : null,
        applicantName,
        applicantEmail,
        applicantPhone,
        skills: req.user && Array.isArray(req.user.skills) ? req.user.skills : [],
        availability: req.user && Array.isArray(req.user.availability) ? req.user.availability : [],
        taskId: chosenTask ? chosenTask._id : null,
        taskName: chosenTask ? chosenTask.name : "Nhiệm vụ chung",
        status: "pending"
      });

      return res.status(201).json({
        success: true,
        message: `Đã gửi đăng ký tham gia "${activity.title}". Ban tổ chức sẽ xét duyệt sớm nhất.`
      });
    } catch (error) {
      return next(error);
    }
  },

  async publicContributeSupport(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return res.status(400).json({ success: false, message: "Chiến dịch không hợp lệ." });
      }

      const campaign = await SupportCampaign.findOne({ _id: id, status: "active" });
      if (!campaign) {
        return res.status(404).json({ success: false, message: "Chiến dịch không tồn tại hoặc đã kết thúc." });
      }

      const kind = req.body.kind === "items" ? "items" : "money";
      const donorName = String(req.body.donorName || (req.user ? req.user.name : "") || "").trim().slice(0, 120);
      const donorContact = String(req.body.donorContact || (req.user ? req.user.phone || req.user.email : "") || "").trim().slice(0, 80);
      const amount = kind === "money" ? Math.max(0, Number.parseInt(req.body.amount, 10) || 0) : 0;
      const itemName = kind === "items" ? String(req.body.itemName || "").trim().slice(0, 120) : "";
      const itemQuantity = kind === "items" ? Math.max(1, Number.parseInt(req.body.itemQuantity, 10) || 1) : 0;
      const itemUnit = kind === "items" ? String(req.body.itemUnit || "phần").trim().slice(0, 30) : "";
      const deliveryMethod = String(req.body.deliveryMethod || "").trim().slice(0, 100);
      const note = String(req.body.note || "").trim().slice(0, 300);

      if (!donorName || (kind === "money" && amount < 10000) || (kind === "items" && !itemName)) {
        return res.status(400).json({
          success: false,
          message: kind === "money"
            ? "Vui lòng nhập tên hiển thị và số tiền tối thiểu 10.000đ."
            : "Vui lòng nhập tên người gửi và hiện vật đóng góp."
        });
      }

      await Contribution.create({
        campaign: campaign._id,
        organizer: campaign.organizer,
        donor: req.user ? req.user._id : null,
        donorName,
        donorContact,
        kind,
        amount,
        itemName,
        itemQuantity,
        itemUnit,
        deliveryMethod,
        note,
        status: "pending"
      });

      return res.status(201).json({
        success: true,
        message: kind === "money"
          ? "Đã ghi nhận thông tin ủng hộ! Ban tổ chức sẽ đối soát và xác nhận vào tiến độ chiến dịch."
          : "Đã ghi nhận đăng ký gửi hiện vật! Ban tổ chức sẽ xác nhận khi tiếp nhận tại điểm tập kết."
      });
    } catch (error) {
      return next(error);
    }
  },

  async publicSupportQr(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) return res.status(404).send("Không tìm thấy chiến dịch.");

      const campaign = await SupportCampaign.findOne({ _id: id, status: "active" })
        .populate("organizer", "organizationName name")
        .lean();
      if (!campaign) return res.status(404).send("Không tìm thấy chiến dịch.");

      const ownerName = campaign.accountName || campaign.organizer?.organizationName || campaign.organizer?.name || "V-CONNECT";
      const payload = `2|99|${campaign.accountNumber || "0000000000"}|${ownerName}|${campaign.bankName || "V-CONNECT"}|0|TIEP SUC ${String(campaign._id).slice(-6).toUpperCase()}`;
      const png = await QRCode.toBuffer(payload, { type: "png", width: 280, margin: 2, errorCorrectionLevel: "M" });
      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "no-store");
      return res.send(png);
    } catch (error) {
      return next(error);
    }
  },

  detail(req, res) {
    return pageResponse.unavailable(req, res);
  },

  createPage(req, res) {
    return pageResponse.unavailable(req, res);
  },

  async create(req, res) {
    res.redirect("/posts");
  }
};
