const mongoose = require("mongoose");
const Activity = require("../models/Activity");
const Contribution = require("../models/Contribution");
const Notification = require("../models/Notification");
const OrganizationKyc = require("../models/OrganizationKyc");
const Registration = require("../models/Registration");
const SupportCampaign = require("../models/SupportCampaign");
const User = require("../models/User");
const authService = require("../services/authService");
const jwt = require("../utils/jwt");
const paths = require("../utils/routePaths");
const paymentGateway = require("../utils/paymentGateway");
const { recordAudit } = require("../utils/auditLogger");
const { renderDashboard, redirectWithFlash, readFlash } = require("../utils/dashboardView");

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `vconnect_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${jwt.SESSION_DURATION_SECONDS}${secure}`
  );
}

const PAGE_SIZE = 12;
const ONLINE_WINDOW_MS = 5 * 60 * 1000;

function isUserCurrentlyOnline(user) {
  if (!user || user.isActive === false || !user.isOnline || !user.lastActiveAt) return false;
  return Date.now() - new Date(user.lastActiveAt).getTime() <= ONLINE_WINDOW_MS;
}

function formatLastSeenVi(date) {
  if (!date) return "Chưa đăng nhập";
  const diffMin = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
  if (diffMin < 1) return "Vừa hoạt động";
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ""));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatDateVi(date) {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN");
}

function formatDateTimeVi(date) {
  if (!date) return "—";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

function csvCell(value) {
  let text = String(value ?? "").replace(/\r?\n/g, " ");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function pagination(page, total, basePath, filters = {}) {
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const search = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value))
  ).toString();
  const suffix = search ? `&${search}` : "";
  return {
    currentPage,
    totalPages,
    previousHref: currentPage > 1 ? `${basePath}?page=${currentPage - 1}${suffix}` : null,
    nextHref: currentPage < totalPages ? `${basePath}?page=${currentPage + 1}${suffix}` : null
  };
}

module.exports = {
  // =========================================================================
  // 1. THỐNG KÊ TỔNG QUAN (CHỈ SỐ + BIỂU ĐỒ TĂNG TRƯỞNG 6 THÁNG + TIẾN ĐỘ CHIẾN DỊCH)
  // =========================================================================
  async adminDashboard(req, res, next) {
    try {
      const now = new Date();
      const months = [];
      for (let offset = 5; offset >= 0; offset -= 1) {
        const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
        months.push({
          year: d.getFullYear(),
          month: d.getMonth(),
          label: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`
        });
      }
      const sixMonthsAgo = new Date(months[0].year, months[0].month, 1);

      const [
        users,
        organizers,
        verifiedOrganizers,
        volunteers,
        lockedUsers,
        activitiesCount,
        openActivitiesCount,
        campaignsData,
        pendingOrganizers,
        confirmedItemsAgg,
        verifiedHoursAgg,
        recentUsersForChart,
        recentRegsForChart,
        recentUsers,
        topOrgActivities
      ] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "organizer" }),
        User.countDocuments({ role: "organizer", organizationStatus: { $in: ["verified", null] } }),
        User.countDocuments({ role: "volunteer" }),
        User.countDocuments({ isActive: false }),
        Activity.countDocuments(),
        Activity.countDocuments({ status: "open" }),
        SupportCampaign.find().populate("organizer", "organizationName name").sort({ raisedAmount: -1 }).lean(),
        User.countDocuments({ role: "organizer", organizationStatus: { $in: ["pending", "needs_info"] } }),
        Contribution.aggregate([
          { $match: { status: "confirmed", kind: "items" } },
          { $group: { _id: null, total: { $sum: "$itemQuantity" } } }
        ]),
        Registration.aggregate([{ $group: { _id: null, total: { $sum: "$verifiedHours" } } }]),
        User.find({ createdAt: { $gte: sixMonthsAgo } }).select("createdAt").lean(),
        Registration.find({ createdAt: { $gte: sixMonthsAgo }, status: { $ne: "cancelled" } }).select("createdAt").lean(),
        User.find().select("name email role organizationName isActive isOnline lastActiveAt organizationStatus createdAt").sort({ createdAt: -1 }).limit(6).lean(),
        Activity.aggregate([
          { $group: { _id: "$organizer", activityCount: { $sum: 1 } } },
          { $sort: { activityCount: -1 } },
          { $limit: 5 }
        ])
      ]);

      const totalRaised = campaignsData.reduce((sum, c) => sum + (Number(c.raisedAmount) || 0), 0);
      const totalDisbursed = campaignsData.reduce(
        (sum, c) => sum + (c.disbursements || []).reduce((s, d) => s + (Number(d.amount) || 0), 0),
        0
      );
      const activeCampaignsCount = campaignsData.filter((c) => c.status === "active").length;
      const totalVerifiedHours = Math.round((verifiedHoursAgg[0]?.total || 0) * 10) / 10;
      const confirmedItemsCount = confirmedItemsAgg[0]?.total || 0;

      // Biểu đồ tăng trưởng người dùng & lượt tham gia hoạt động 6 tháng gần nhất (trục Y chia tỷ lệ chuẩn)
      const calcAxisMax = (rawMax) => {
        if (rawMax <= 2) return 2;
        if (rawMax <= 4) return 4;
        if (rawMax <= 6) return 6;
        if (rawMax <= 10) return 10;
        const step = Math.pow(10, Math.floor(Math.log10(rawMax)));
        const nice = Math.ceil(rawMax / (step / 2)) * (step / 2);
        return nice % 2 === 0 ? nice : nice + 1;
      };

      const userGrowthSeries = months.map((m) => {
        const count = recentUsersForChart.filter((u) => {
          const dt = new Date(u.createdAt);
          return dt.getFullYear() === m.year && dt.getMonth() === m.month;
        }).length;
        return { label: m.label, count };
      });
      const rawUserMax = Math.max(...userGrowthSeries.map((x) => x.count), 0);
      const userGrowthAxisMax = calcAxisMax(rawUserMax);

      const participationSeries = months.map((m) => {
        const count = recentRegsForChart.filter((r) => {
          const dt = new Date(r.createdAt);
          return dt.getFullYear() === m.year && dt.getMonth() === m.month;
        }).length;
        return { label: m.label, count };
      });
      const rawParticipationMax = Math.max(...participationSeries.map((x) => x.count), 0);
      const participationAxisMax = calcAxisMax(rawParticipationMax);

      const orgIds = topOrgActivities.map((o) => o._id).filter(Boolean);
      const orgUsers = orgIds.length
        ? await User.find({ _id: { $in: orgIds } }).select("name organizationName organizationStatus").lean()
        : [];
      const orgUserMap = new Map(orgUsers.map((u) => [String(u._id), u]));
      const topOrganizers = topOrgActivities.map((row) => {
        const u = orgUserMap.get(String(row._id));
        const orgRaised = campaignsData
          .filter((c) => String(c.organizer?._id || c.organizer) === String(row._id))
          .reduce((s, c) => s + (Number(c.raisedAmount) || 0), 0);
        return {
          name: u?.organizationName || u?.name || "Ban tổ chức",
          verified: (u?.organizationStatus || "verified") === "verified",
          activityCount: row.activityCount,
          totalRaised: orgRaised
        };
      });

      return renderDashboard(res, "admin", {
        title: "Thống kê tổng quan",
        view: "pages/dashboard"
      }, {
        ...readFlash(req),
        summary: {
          users,
          organizers,
          verifiedOrganizers,
          volunteers,
          lockedUsers,
          activitiesCount,
          openActivitiesCount,
          campaignsCount: campaignsData.length,
          activeCampaignsCount,
          pendingOrganizers,
          totalRaised,
          totalDisbursed,
          confirmedItemsCount,
          totalVerifiedHours
        },
        userGrowthAxisMax,
        userGrowthSeries: userGrowthSeries.map((x) => ({
          ...x,
          height: x.count > 0 ? Math.max(4, Math.round((x.count / userGrowthAxisMax) * 100)) : 0,
          isPeak: x.count > 0 && x.count === rawUserMax
        })),
        participationAxisMax,
        participationSeries: participationSeries.map((x) => ({
          ...x,
          height: x.count > 0 ? Math.max(4, Math.round((x.count / participationAxisMax) * 100)) : 0,
          isPeak: x.count > 0 && x.count === rawParticipationMax
        })),
        campaignProgressList: campaignsData.slice(0, 6).map((c) => ({
          ...c,
          pct: c.targetAmount > 0 ? Math.min(100, Math.round(((c.raisedAmount || 0) / c.targetAmount) * 100)) : 0
        })),
        topOrganizers,
        recentUsers: recentUsers.map((u) => ({
          ...u,
          currentlyOnline: isUserCurrentlyOnline(u),
          lastSeenLabel: formatLastSeenVi(u.lastActiveAt)
        })),
        formatDateVi
      });
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 2. QUẢN LÝ NGƯỜI DÙNG & TỔ CHỨC (ĐÃ GỘP)
  // =========================================================================
  async adminUsers(req, res, next) {
    try {
      const query = String(req.query.q || "").trim().slice(0, 100);
      const role = ["admin", "organizer", "volunteer"].includes(req.query.role) ? req.query.role : "";
      const state = ["online", "offline", "locked"].includes(req.query.state) ? req.query.state : "";
      const orgStatus = ["unverified", "verified", "pending", "needs_info", "rejected"].includes(req.query.orgStatus)
        ? req.query.orgStatus
        : "";
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const onlineCutoff = new Date(Date.now() - ONLINE_WINDOW_MS);

      const filter = {};
      if (query) {
        const search = new RegExp(escapeRegex(query), "i");
        filter.$or = [{ name: search }, { email: search }, { organizationName: search }, { phone: search }];
      }
      if (role) filter.role = role;
      if (orgStatus) {
        filter.role = "organizer";
        filter.organizationStatus = orgStatus === "verified" ? { $in: ["verified", null] } : orgStatus;
      }
      if (state === "locked") {
        filter.isActive = false;
      } else if (state === "online") {
        filter.isActive = { $ne: false };
        filter.isOnline = true;
        filter.lastActiveAt = { $gte: onlineCutoff };
      } else if (state === "offline") {
        filter.isActive = { $ne: false };
        filter.$and = [
          ...(filter.$and || []),
          { $or: [{ isOnline: { $ne: true } }, { lastActiveAt: null }, { lastActiveAt: { $lt: onlineCutoff } }] }
        ];
      }

      const [total, actAgg, campAgg, volRegAgg, pendingKycCount] = await Promise.all([
        User.countDocuments(filter),
        Activity.aggregate([{ $group: { _id: "$organizer", count: { $sum: 1 } } }]),
        SupportCampaign.aggregate([{ $group: { _id: "$organizer", count: { $sum: 1 }, raised: { $sum: "$raisedAmount" } } }]),
        Registration.aggregate([
          { $match: { status: { $in: ["approved", "completed"] } } },
          { $group: { _id: "$volunteer", count: { $sum: 1 }, hours: { $sum: "$verifiedHours" } } }
        ]),
        OrganizationKyc.countDocuments({ status: "pending" })
      ]);

      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const currentPage = Math.min(page, pages);
      const rawUsers = await User.find(filter)
        .select("name email phone avatar role organizationName region bio skills availability volunteerProfile isActive lockReason isOnline lastActiveAt organizationStatus organizationVerifiedAt createdAt")
        .sort({ isOnline: -1, lastActiveAt: -1, createdAt: -1 })
        .skip((currentPage - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean();

      const actMap = new Map(actAgg.map((a) => [String(a._id), a.count]));
      const campMap = new Map(campAgg.map((c) => [String(c._id), { count: c.count, raised: c.raised || 0 }]));
      const volMap = new Map(volRegAgg.map((v) => [String(v._id), { count: v.count, hours: Math.round((v.hours || 0) * 10) / 10 }]));

      const users = rawUsers.map((u) => {
        const key = String(u._id);
        const cInfo = campMap.get(key) || { count: 0, raised: 0 };
        const vInfo = volMap.get(key) || { count: 0, hours: 0 };
        const vp = u.volunteerProfile || {};
        return {
          ...u,
          organizationStatus: u.organizationStatus || "verified",
          currentlyOnline: isUserCurrentlyOnline(u),
          lastSeenLabel: formatLastSeenVi(u.lastActiveAt),
          activityCount: actMap.get(key) || 0,
          campaignCount: cInfo.count,
          totalRaised: cInfo.raised,
          joinedActivitiesCount: vInfo.count,
          verifiedHours: vInfo.hours,
          displayRegion: vp.region || u.region || "",
          displaySkills: (vp.skills && vp.skills.length) ? vp.skills : (u.skills || []),
          displayInterests: vp.interests || [],
          displayAvailability: (vp.availability && vp.availability.length) ? vp.availability : (u.availability || [])
        };
      });

      return renderDashboard(res, "admin", { title: "Quản lý người dùng & Tổ chức", view: "pages/users" }, {
        ...readFlash(req),
        users,
        query,
        selectedRole: role,
        selectedState: state,
        selectedOrgStatus: orgStatus,
        currentAdminId: String(req.user._id),
        pagination: pagination(page, total, paths.admin.users, { q: query, role, state, orgStatus }),
        total,
        pendingKycCount,
        formatDateVi,
        formatDateTimeVi
      });
    } catch (error) {
      next(error);
    }
  },

  async adminToggleUserStatus(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.admin.users, "error", "Tài khoản không hợp lệ.");
      }
      if (String(id) === String(req.user._id)) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không thể tự khóa tài khoản quản trị viên đang đăng nhập.");
      }

      const target = await User.findById(id);
      if (!target) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không tìm thấy tài khoản.");
      }

      const nextActive = target.isActive === false;
      const reason = String(req.body.reason || "").trim().slice(0, 200);
      target.isActive = nextActive;
      target.lockReason = nextActive ? "" : (reason || "Vi phạm quy định cộng đồng V-CONNECT");
      if (!nextActive) target.isOnline = false;
      await target.save();

      await Notification.create({
        recipient: target._id,
        sender: req.user._id,
        type: "security",
        title: nextActive ? "Tài khoản đã được mở khóa" : "Tài khoản bị tạm khóa",
        message: nextActive
          ? "Tài khoản của bạn đã được quản trị viên mở khóa và có thể sử dụng bình thường."
          : `Tài khoản của bạn đã bị tạm khóa. Lý do: ${target.lockReason}`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: nextActive ? "user_unlocked" : "user_locked",
        targetType: "user",
        targetId: target._id,
        targetLabel: `${target.name} (${target.email})`,
        details: nextActive ? "Mở khóa tài khoản" : `Khóa tài khoản · Lý do: ${target.lockReason}`
      });

      return redirectWithFlash(
        res,
        paths.admin.users,
        "success",
        nextActive ? `Đã mở khóa tài khoản "${target.name}".` : `Đã khóa tài khoản "${target.name}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async adminUpdateUserRole(req, res, next) {
    try {
      const { id } = req.params;
      const newRole = ["volunteer", "organizer", "admin"].includes(req.body.role) ? req.body.role : null;
      if (!isValidId(id) || !newRole) {
        return redirectWithFlash(res, paths.admin.users, "error", "Thông tin phân quyền không hợp lệ.");
      }
      if (String(id) === String(req.user._id) && newRole !== "admin") {
        return redirectWithFlash(res, paths.admin.users, "error", "Không thể tự hạ quyền quản trị viên đang đăng nhập.");
      }

      const target = await User.findById(id);
      if (!target) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không tìm thấy tài khoản.");
      }

      const oldRole = target.role;
      target.role = newRole;
      if (newRole === "organizer" && !target.organizationStatus) {
        target.organizationStatus = "verified";
      }
      await target.save();

      await Notification.create({
        recipient: target._id,
        sender: req.user._id,
        type: "system",
        title: "Cập nhật vai trò tài khoản",
        message: `Quản trị viên đã cập nhật vai trò tài khoản của bạn từ "${oldRole}" sang "${newRole}".`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "user_role_changed",
        targetType: "user",
        targetId: target._id,
        targetLabel: `${target.name} (${target.email})`,
        details: `Đổi vai trò: ${oldRole} → ${newRole}`
      });

      return redirectWithFlash(res, paths.admin.users, "success", `Đã đổi vai trò "${target.name}" thành ${newRole}.`);
    } catch (error) {
      next(error);
    }
  },

  async adminDeleteUser(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.admin.users, "error", "Tài khoản không hợp lệ.");
      }
      if (String(id) === String(req.user._id)) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không thể tự xóa tài khoản quản trị viên đang đăng nhập.");
      }

      const deleted = await User.findByIdAndDelete(id);
      if (!deleted) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không tìm thấy tài khoản.");
      }

      await Promise.all([
        Notification.deleteMany({ recipient: id }).catch(() => {}),
        Registration.deleteMany({ volunteer: id }).catch(() => {})
      ]);

      await recordAudit({
        actor: req.user,
        action: "user_deleted",
        targetType: "user",
        targetId: id,
        targetLabel: `${deleted.name} (${deleted.email})`,
        details: `Xóa tài khoản vai trò ${deleted.role}`
      });

      return redirectWithFlash(res, paths.admin.users, "success", `Đã xóa tài khoản "${deleted.name}".`);
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 2B. PHÊ DUYỆT HỒ SƠ BAN TỔ CHỨC
  // =========================================================================
  async adminUpdateOrganizationStatus(req, res, next) {
    try {
      const { id } = req.params;
      const orgStatus = ["verified", "pending", "needs_info", "rejected"].includes(req.body.organizationStatus)
        ? req.body.organizationStatus
        : null;
      if (!isValidId(id) || !orgStatus) {
        return redirectWithFlash(res, paths.admin.users, "error", "Trạng thái xác minh không hợp lệ.");
      }

      const org = await User.findOne({ _id: id, role: "organizer" });
      if (!org) {
        return redirectWithFlash(res, paths.admin.users, "error", "Không tìm thấy tổ chức.");
      }

      org.organizationStatus = orgStatus;
      org.organizationVerifiedAt = orgStatus === "verified" ? new Date() : null;
      await org.save();

      const statusLabel =
        orgStatus === "verified"
          ? "Đã phê duyệt"
          : orgStatus === "needs_info"
            ? "Yêu cầu bổ sung hồ sơ"
            : orgStatus === "rejected"
              ? "Từ chối hồ sơ"
              : "Chờ phê duyệt";

      await Notification.create({
        recipient: org._id,
        sender: req.user._id,
        type: "system",
        title: `Hồ sơ Ban tổ chức · ${statusLabel}`,
        message:
          orgStatus === "verified"
            ? `Tổ chức "${org.organizationName || org.name}" đã được quản trị viên phê duyệt và xác minh uy tín trên V-CONNECT.`
            : orgStatus === "needs_info"
              ? `Quản trị viên yêu cầu "${org.organizationName || org.name}" bổ sung thông tin minh chứng uy tín trong mục Cài đặt tổ chức.`
              : orgStatus === "rejected"
                ? `Hồ sơ tổ chức "${org.organizationName || org.name}" chưa đạt tiêu chí phê duyệt. Vui lòng cập nhật lại thông tin đơn vị.`
                : `Hồ sơ tổ chức "${org.organizationName || org.name}" đang chờ quản trị viên phê duyệt.`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "organization_status_changed",
        targetType: "organization",
        targetId: org._id,
        targetLabel: org.organizationName || org.name,
        details: `Cập nhật hồ sơ tổ chức → ${statusLabel}`
      });

      return redirectWithFlash(
        res,
        `${paths.admin.users}?role=organizer`,
        "success",
        `Đã cập nhật "${org.organizationName || org.name}" → ${statusLabel}.`
      );
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 2C. DUYỆT HỒ SƠ XÁC MINH BAN TỔ CHỨC (KYC)
  // =========================================================================
  async adminKycPage(req, res, next) {
    try {
      const status = ["pending", "verified", "rejected", "all"].includes(req.query.status)
        ? req.query.status
        : "pending";
      const orgType = Object.keys(OrganizationKyc.KYC_TYPES).includes(req.query.type) ? req.query.type : "";
      const query = String(req.query.q || "").trim().slice(0, 100);

      const filter = {};
      if (status !== "all") filter.status = status;
      if (orgType) filter.organizationType = orgType;

      const [rawKycs, statusCounts] = await Promise.all([
        OrganizationKyc.find(filter)
          .select("-documents.dataUrl")
          .populate("organizer", "name email phone avatar organizationName organizationStatus createdAt")
          .populate("reviewedBy", "name")
          .sort({ submittedAt: -1 })
          .limit(80)
          .lean(),
        OrganizationKyc.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }])
      ]);

      const countMap = Object.fromEntries(statusCounts.map((c) => [c._id, c.count]));
      const lowerQ = query.toLowerCase();
      const applications = rawKycs.filter((item) => {
        if (!item.organizer) return false;
        if (!lowerQ) return true;
        const hay = `${item.organizer.organizationName || ""} ${item.organizer.name || ""} ${item.organizer.email || ""} ${item.organizer.phone || ""}`.toLowerCase();
        return hay.includes(lowerQ);
      });

      return renderDashboard(res, "admin", {
        title: "Duyệt hồ sơ xác minh Ban tổ chức (KYC)",
        view: "pages/admin-kyc"
      }, {
        ...readFlash(req),
        activePath: paths.admin.users,
        applications,
        kycTypes: OrganizationKyc.KYC_TYPES,
        selectedStatus: status,
        selectedType: orgType,
        query,
        counts: {
          pending: countMap.pending || 0,
          verified: countMap.verified || 0,
          rejected: countMap.rejected || 0,
          all: (countMap.pending || 0) + (countMap.verified || 0) + (countMap.rejected || 0)
        },
        formatDateVi,
        formatDateTimeVi
      });
    } catch (error) {
      next(error);
    }
  },

  async adminKycApprove(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.admin.kyc, "error", "Hồ sơ xác minh không hợp lệ.");
      }

      const kyc = await OrganizationKyc.findById(id).populate("organizer", "name organizationName email");
      if (!kyc || !kyc.organizer) {
        return redirectWithFlash(res, paths.admin.kyc, "error", "Không tìm thấy hồ sơ xác minh.");
      }

      const now = new Date();
      kyc.status = "verified";
      kyc.rejectionReason = "";
      kyc.reviewedAt = now;
      kyc.reviewedBy = req.user._id;
      await kyc.save();

      await User.updateOne(
        { _id: kyc.organizer._id },
        {
          $set: {
            organizationStatus: "verified",
            organizationType: kyc.organizationType,
            organizationVerifiedAt: now,
            kycRejectionReason: ""
          }
        }
      );

      await Notification.create({
        recipient: kyc.organizer._id,
        sender: req.user._id,
        type: "system",
        title: "Hồ sơ xác minh Ban tổ chức đã được phê duyệt",
        message: `Chúc mừng! Hồ sơ xác minh của "${kyc.organizer.organizationName || kyc.organizer.name}" đã được Quản trị viên phê duyệt. Bạn đã có thể tạo hoạt động tình nguyện và chiến dịch Tiếp sức.`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_kyc_approved",
        targetType: "organization",
        targetId: kyc.organizer._id,
        targetLabel: kyc.organizer.organizationName || kyc.organizer.name,
        details: `Phê duyệt hồ sơ KYC (${OrganizationKyc.KYC_TYPES[kyc.organizationType]?.shortLabel || kyc.organizationType})`
      });

      return redirectWithFlash(
        res,
        paths.admin.kyc,
        "success",
        `Đã phê duyệt hồ sơ xác minh của "${kyc.organizer.organizationName || kyc.organizer.name}".`
      );
    } catch (error) {
      next(error);
    }
  },

  async adminKycReject(req, res, next) {
    try {
      const { id } = req.params;
      const reason = String(req.body.reason || "").trim().slice(0, 800);
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.admin.kyc, "error", "Hồ sơ xác minh không hợp lệ.");
      }
      if (!reason) {
        return redirectWithFlash(res, paths.admin.kyc, "error", "Vui lòng nhập lý do từ chối hồ sơ xác minh.");
      }

      const kyc = await OrganizationKyc.findById(id).populate("organizer", "name organizationName email");
      if (!kyc || !kyc.organizer) {
        return redirectWithFlash(res, paths.admin.kyc, "error", "Không tìm thấy hồ sơ xác minh.");
      }

      const now = new Date();
      kyc.status = "rejected";
      kyc.rejectionReason = reason;
      kyc.reviewedAt = now;
      kyc.reviewedBy = req.user._id;
      await kyc.save();

      await User.updateOne(
        { _id: kyc.organizer._id },
        {
          $set: {
            organizationStatus: "rejected",
            kycRejectionReason: reason,
            organizationVerifiedAt: null
          }
        }
      );

      await Notification.create({
        recipient: kyc.organizer._id,
        sender: req.user._id,
        type: "urgent",
        title: "Hồ sơ xác minh Ban tổ chức chưa được duyệt",
        message: `Hồ sơ xác minh của "${kyc.organizer.organizationName || kyc.organizer.name}" bị từ chối. Lý do: ${reason}. Vui lòng bổ sung và gửi lại hồ sơ tại mục Xác minh tổ chức.`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_kyc_rejected",
        targetType: "organization",
        targetId: kyc.organizer._id,
        targetLabel: kyc.organizer.organizationName || kyc.organizer.name,
        details: `Từ chối hồ sơ KYC · Lý do: ${reason}`
      });

      return redirectWithFlash(
        res,
        paths.admin.kyc,
        "success",
        `Đã từ chối hồ sơ của "${kyc.organizer.organizationName || kyc.organizer.name}" và gửi lý do phản hồi.`
      );
    } catch (error) {
      next(error);
    }
  },

  async adminKycFile(req, res, next) {
    try {
      const { id, slot } = req.params;
      if (!isValidId(id)) {
        return res.status(404).type("text/plain").send("Hồ sơ không hợp lệ.");
      }
      const kyc = await OrganizationKyc.findById(id).lean();
      const doc = kyc && (kyc.documents || []).find((d) => d.slot === String(slot || ""));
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
  },

  // =========================================================================
  // 3. KIỂM DUYỆT CHIẾN DỊCH (HOẠT ĐỘNG & TIẾP SỨC)
  // =========================================================================
  async adminCampaigns(req, res, next) {
    try {
      const rawSection = String(req.query.section || req.query.tab || "activities");
      const section = ["activities", "support"].includes(rawSection) ? rawSection : "activities";
      const query = String(req.query.q || "").trim().slice(0, 100);
      const status = String(req.query.status || "").trim();
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);

      const actFilter = {};
      const supFilter = {};

      if (query) {
        const regex = new RegExp(escapeRegex(query), "i");
        actFilter.$or = [{ title: regex }, { location: regex }, { category: regex }];
        supFilter.$or = [{ title: regex }, { description: regex }, { receiveAddress: regex }];
      }
      if (section === "activities" && ["open", "closed", "completed"].includes(status)) {
        actFilter.status = status;
      }
      if (section === "support" && ["active", "ended"].includes(status)) {
        supFilter.status = status;
      }

      const [activitiesTotal, supportTotal] = await Promise.all([
        Activity.countDocuments(actFilter),
        SupportCampaign.countDocuments(supFilter)
      ]);

      const activeTotal = section === "support" ? supportTotal : activitiesTotal;
      const pages = Math.max(1, Math.ceil(activeTotal / PAGE_SIZE));
      const currentPage = Math.min(page, pages);
      const skip = (currentPage - 1) * PAGE_SIZE;

      let activities = [];
      let supportCampaigns = [];

      if (section === "activities") {
        const [rawActivities, regCounts] = await Promise.all([
          Activity.find(actFilter)
            .populate("organizer", "name organizationName email")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(PAGE_SIZE)
            .lean(),
          Registration.aggregate([
            { $match: { status: { $in: ["pending", "approved", "completed"] } } },
            { $group: { _id: "$activity", total: { $sum: 1 } } }
          ])
        ]);
        const regMap = new Map(regCounts.map((r) => [String(r._id), r.total]));
        activities = rawActivities.map((a) => ({ ...a, registrationCount: regMap.get(String(a._id)) || 0 }));
      } else {
        const [rawCampaigns, contribCounts] = await Promise.all([
          SupportCampaign.find(supFilter)
            .populate("organizer", "name organizationName email sepayConnectedAt")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(PAGE_SIZE)
            .lean(),
          Contribution.aggregate([{ $group: { _id: "$campaign", total: { $sum: 1 } } }])
        ]);
        const contribMap = new Map(contribCounts.map((c) => [String(c._id), c.total]));
        supportCampaigns = rawCampaigns.map((c) => {
          const disbursedAmount = (c.disbursements || []).reduce((s, d) => s + (Number(d.amount) || 0), 0);
          const raisedAmount = Number(c.raisedAmount) || 0;
          return {
            ...c,
            contributionCount: contribMap.get(String(c._id)) || 0,
            disbursedAmount,
            pendingEscrowAmount: Math.max(0, raisedAmount - disbursedAmount)
          };
        });
      }

      const gatewayStatus = paymentGateway.getGatewayStatus(req);

      return renderDashboard(res, "admin", {
        title: "Kiểm duyệt chiến dịch",
        view: "pages/admin-campaigns"
      }, {
        ...readFlash(req),
        section,
        query,
        selectedStatus: status,
        activities,
        supportCampaigns,
        activitiesTotal,
        supportTotal,
        gatewayStatus,
        pagination: pagination(page, activeTotal, paths.admin.campaigns, { section, q: query, status }),
        formatDateVi,
        formatDateTimeVi
      });
    } catch (error) {
      next(error);
    }
  },

  async adminUpdateActivityStatus(req, res, next) {
    try {
      const { id } = req.params;
      const status = ["open", "closed", "completed"].includes(req.body.status) ? req.body.status : null;
      if (!isValidId(id) || !status) {
        return redirectWithFlash(res, paths.admin.campaigns, "error", "Trạng thái hoạt động không hợp lệ.");
      }

      const activity = await Activity.findByIdAndUpdate(id, { $set: { status } }, { new: true });
      if (!activity) {
        return redirectWithFlash(res, paths.admin.campaigns, "error", "Không tìm thấy hoạt động.");
      }

      const label = status === "open" ? "Mở lại" : status === "closed" ? "Tạm đóng" : "Hoàn thành";
      await Notification.create({
        recipient: activity.organizer,
        sender: req.user._id,
        activity: activity._id,
        type: "system",
        title: `Quản trị viên đã ${label.toLowerCase()} hoạt động`,
        message: `Hoạt động "${activity.title}" đã được quản trị viên chuyển sang trạng thái "${label}".`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_activity_status",
        targetType: "activity",
        targetId: activity._id,
        targetLabel: activity.title,
        details: `Chuyển trạng thái hoạt động → ${status}`
      });

      return redirectWithFlash(res, `${paths.admin.campaigns}?section=activities`, "success", `Đã chuyển "${activity.title}" sang ${label}.`);
    } catch (error) {
      next(error);
    }
  },

  async adminDeleteActivity(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, paths.admin.campaigns, "error", "Mã hoạt động không hợp lệ.");
      }

      const deleted = await Activity.findByIdAndDelete(id);
      if (!deleted) {
        return redirectWithFlash(res, paths.admin.campaigns, "error", "Không tìm thấy hoạt động.");
      }
      await Registration.deleteMany({ activity: id });

      await Notification.create({
        recipient: deleted.organizer,
        sender: req.user._id,
        type: "urgent",
        title: "Hoạt động đã bị gỡ bởi quản trị viên",
        message: `Hoạt động "${deleted.title}" đã bị gỡ khỏi hệ thống V-CONNECT do vi phạm chính sách kiểm duyệt.`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_activity_deleted",
        targetType: "activity",
        targetId: id,
        targetLabel: deleted.title,
        details: "Gỡ hoạt động và các bản ghi đăng ký liên quan"
      });

      return redirectWithFlash(res, `${paths.admin.campaigns}?section=activities`, "success", `Đã xóa hoạt động "${deleted.title}".`);
    } catch (error) {
      next(error);
    }
  },

  async adminUpdateSupportStatus(req, res, next) {
    try {
      const { id } = req.params;
      const status = ["active", "ended"].includes(req.body.status) ? req.body.status : null;
      if (!isValidId(id) || !status) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?tab=support`, "error", "Trạng thái chiến dịch không hợp lệ.");
      }

      const campaign = await SupportCampaign.findByIdAndUpdate(id, { $set: { status } }, { new: true });
      if (!campaign) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?tab=support`, "error", "Không tìm thấy chiến dịch Tiếp sức.");
      }

      const label = status === "active" ? "Mở lại kêu gọi" : "Tạm dừng / kết thúc";
      await Notification.create({
        recipient: campaign.organizer,
        sender: req.user._id,
        type: "system",
        title: `Quản trị viên đã cập nhật chiến dịch Tiếp sức`,
        message: `Chiến dịch "${campaign.title}" đã được quản trị viên chuyển sang trạng thái "${label}".`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_support_status",
        targetType: "campaign",
        targetId: campaign._id,
        targetLabel: campaign.title,
        details: `Chuyển trạng thái chiến dịch Tiếp sức → ${status}`
      });

      return redirectWithFlash(res, `${paths.admin.campaigns}?section=support`, "success", `Đã chuyển chiến dịch "${campaign.title}" sang ${label}.`);
    } catch (error) {
      next(error);
    }
  },

  async adminDeleteSupport(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?tab=support`, "error", "Mã chiến dịch không hợp lệ.");
      }

      const deleted = await SupportCampaign.findByIdAndDelete(id);
      if (!deleted) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?tab=support`, "error", "Không tìm thấy chiến dịch Tiếp sức.");
      }
      await Contribution.deleteMany({ campaign: id });

      await Notification.create({
        recipient: deleted.organizer,
        sender: req.user._id,
        type: "urgent",
        title: "Chiến dịch Tiếp sức đã bị gỡ bởi quản trị viên",
        message: `Chiến dịch "${deleted.title}" đã bị gỡ khỏi hệ thống V-CONNECT do vi phạm quy định kiểm duyệt.`
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_support_deleted",
        targetType: "campaign",
        targetId: id,
        targetLabel: deleted.title,
        details: "Gỡ chiến dịch Tiếp sức và các đóng góp liên quan"
      });

      return redirectWithFlash(res, `${paths.admin.campaigns}?section=support`, "success", `Đã xóa chiến dịch "${deleted.title}".`);
    } catch (error) {
      next(error);
    }
  },

  async adminDisburseSupport(req, res, next) {
    try {
      const { id } = req.params;
      if (!isValidId(id)) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?section=support`, "error", "Mã chiến dịch không hợp lệ.");
      }

      const campaign = await SupportCampaign.findById(id);
      if (!campaign) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?section=support`, "error", "Không tìm thấy chiến dịch Tiếp sức.");
      }

      const amount = Math.max(0, Number.parseInt(req.body.amount, 10) || 0);
      const title = String(req.body.title || "").trim().slice(0, 140) || "Giải ngân từ Quỹ trung gian V-CONNECT";
      const note = String(req.body.note || "").trim().slice(0, 500);
      if (amount < 1000) {
        return redirectWithFlash(res, `${paths.admin.campaigns}?section=support`, "error", "Số tiền giải ngân tối thiểu là 1.000đ.");
      }

      const bankNote = [
        campaign.bankName ? `${campaign.bankName}` : "",
        campaign.accountNumber ? `STK ${campaign.accountNumber}` : "",
        campaign.accountName ? `(${campaign.accountName})` : ""
      ]
        .filter(Boolean)
        .join(" · ");
      const fullNote = [note, bankNote ? `Chuyển về BTC: ${bankNote}` : ""].filter(Boolean).join(" | ").slice(0, 500);

      campaign.disbursements.unshift({
        title,
        amount,
        itemSummary: "",
        note: fullNote,
        evidenceImage: "",
        disbursedAt: new Date()
      });
      await campaign.save();

      await Notification.create({
        recipient: campaign.organizer,
        sender: req.user._id,
        type: "system",
        title: `Đã giải ngân ${amount.toLocaleString("vi-VN")}đ · ${campaign.title}`,
        message: `Quản trị viên V-CONNECT đã ghi nhận giải ngân ${amount.toLocaleString("vi-VN")}đ từ Quỹ trung gian về tài khoản Ban tổ chức (${bankNote || "theo hồ sơ chiến dịch"}). ${note}`.trim()
      }).catch(() => {});

      await recordAudit({
        actor: req.user,
        action: "admin_escrow_disbursed",
        targetType: "campaign",
        targetId: campaign._id,
        targetLabel: campaign.title,
        details: `Giải ngân ${amount.toLocaleString("vi-VN")}đ từ Quỹ trung gian → ${bankNote || "BTC"}`
      });

      return redirectWithFlash(
        res,
        `${paths.admin.campaigns}?section=support`,
        "success",
        `Đã ghi nhận giải ngân ${amount.toLocaleString("vi-VN")}đ cho chiến dịch "${campaign.title}".`
      );
    } catch (error) {
      next(error);
    }
  },

  // =========================================================================
  // 4. XUẤT BÁO CÁO CSV TOÀN HỆ THỐNG
  // =========================================================================
  async adminExportAnalyticsCsv(req, res, next) {
    try {
      const [users, activities, campaigns, registrations] = await Promise.all([
        User.find().select("name email role organizationName isActive organizationStatus createdAt").lean(),
        Activity.find().populate("organizer", "organizationName name").lean(),
        SupportCampaign.find().populate("organizer", "organizationName name").lean(),
        Registration.find().select("verifiedHours status certificateCode").lean()
      ]);

      const totalHours = Math.round(registrations.reduce((s, r) => s + (Number(r.verifiedHours) || 0), 0) * 10) / 10;
      const totalRaised = campaigns.reduce((s, c) => s + (Number(c.raisedAmount) || 0), 0);

      const lines = [
        ["BÁO CÁO TỔNG HỢP HỆ THỐNG V-CONNECT", formatDateTimeVi(new Date())].map(csvCell).join(","),
        "",
        ["Chỉ số", "Giá trị"].map(csvCell).join(","),
        ["Tổng tài khoản", users.length].map(csvCell).join(","),
        ["Ban tổ chức", users.filter((u) => u.role === "organizer").length].map(csvCell).join(","),
        ["Tình nguyện viên", users.filter((u) => u.role === "volunteer").length].map(csvCell).join(","),
        ["Tổng hoạt động", activities.length].map(csvCell).join(","),
        ["Tổng lượt đăng ký", registrations.length].map(csvCell).join(","),
        ["Tổng giờ tình nguyện xác minh", totalHours].map(csvCell).join(","),
        ["Tổng chiến dịch Tiếp sức", campaigns.length].map(csvCell).join(","),
        ["Tổng tiền huy động (VNĐ)", totalRaised].map(csvCell).join(","),
        "",
        ["DANH SÁCH CHIẾN DỊCH TIẾP SỨC", "Ban tổ chức", "Đã huy động (VNĐ)", "Mục tiêu (VNĐ)", "Trạng thái"].map(csvCell).join(","),
        ...campaigns.map((c) => [
          c.title,
          c.organizer?.organizationName || c.organizer?.name || "",
          c.raisedAmount || 0,
          c.targetAmount || 0,
          c.status
        ].map(csvCell).join(","))
      ];

      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="v-connect-admin-report.csv"');
      return res.send(`\uFEFF${lines.join("\n")}`);
    } catch (error) {
      next(error);
    }
  },

  adminUnavailable(title) {
    return (req, res) => renderDashboard(res, "admin", {
      title,
      view: "pages/unavailable"
    }, {
      featureTitle: title,
      limitation: "Mục này chưa có dữ liệu để hiển thị."
    });
  },

  // =========================================================================
  // ORGANIZER SETTINGS & PASSWORD
  // =========================================================================
  organizerSettings(req, res) {
    return renderDashboard(res, "organizer", {
      title: "Cài đặt tổ chức",
      view: "pages/settings"
    }, { account: req.user, notice: null, noticeType: null, passwordNotice: null, passwordNoticeType: null });
  },

  async updateOrganizerSettings(req, res, next) {
    try {
      const organizationName = String(req.body.organizationName || "").trim();
      const name = String(req.body.name || "").trim();
      const phone = String(req.body.phone || "").trim();
      const hasAvatarField = typeof req.body.avatar === "string";
      const avatar = hasAvatarField ? req.body.avatar.trim() : undefined;
      if (!organizationName || !name || !phone || organizationName.length > 120 || name.length > 120 || phone.length > 30) {
        return renderDashboard(res.status(400), "organizer", {
          title: "Cài đặt tổ chức",
          view: "pages/settings"
        }, {
          account: req.user,
          notice: "Vui lòng nhập tên tổ chức, người đại diện và số điện thoại hợp lệ.",
          noticeType: "error",
          passwordNotice: null,
          passwordNoticeType: null
        });
      }
      if (hasAvatarField && avatar) {
        const match = avatar.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=]+)$/);
        const byteLength = match ? Buffer.byteLength(match[2], "base64") : 0;
        if (!match || byteLength === 0 || byteLength > 1024 * 1024) {
          return renderDashboard(res.status(400), "organizer", {
            title: "Cài đặt tổ chức",
            view: "pages/settings"
          }, {
            account: req.user,
            notice: "Vui lòng chọn ảnh PNG, JPG, WEBP hoặc GIF có dung lượng tối đa 1 MB.",
            noticeType: "error",
            passwordNotice: null,
            passwordNoticeType: null
          });
        }
      }
      const updateFields = { organizationName, name, phone };
      if (hasAvatarField) updateFields.avatar = avatar;
      const updateResult = await User.updateOne(
        { _id: req.user._id, role: "organizer" },
        { $set: updateFields }
      );
      if (!updateResult.matchedCount) {
        return res.status(404).type("text/plain").send("Không tìm thấy tài khoản Organizer.");
      }
      const account = await User.findById(req.user._id).select("name email role organizationName phone avatar");
      if (!account) {
        return res.status(404).type("text/plain").send("Không tìm thấy tài khoản Organizer.");
      }
      res.req.user = account;
      return renderDashboard(res, "organizer", {
        title: "Cài đặt tổ chức",
        view: "pages/settings"
      }, {
        account,
        notice: "Thông tin tổ chức đã được cập nhật.",
        noticeType: "success",
        passwordNotice: null,
        passwordNoticeType: null
      });
    } catch (error) {
      next(error);
    }
  },

  async updateOrganizerPassword(req, res, next) {
    try {
      const currentPassword = String(req.body.currentPassword || "");
      const newPassword = String(req.body.newPassword || "");
      const confirmPassword = String(req.body.confirmPassword || "");
      const renderPasswordFeedback = (status, passwordNotice, passwordNoticeType) =>
        renderDashboard(res.status(status), "organizer", {
          title: "Cài đặt tổ chức",
          view: "pages/settings"
        }, { account: req.user, notice: null, noticeType: null, passwordNotice, passwordNoticeType });

      if (!currentPassword || currentPassword.length > 256) {
        return renderPasswordFeedback(400, "Vui lòng nhập mật khẩu hiện tại.", "error");
      }
      if (newPassword.length < 8 || newPassword.length > 256) {
        return renderPasswordFeedback(400, "Mật khẩu mới phải có từ 8 đến 256 ký tự.", "error");
      }
      if (newPassword !== confirmPassword) {
        return renderPasswordFeedback(400, "Mật khẩu nhập lại chưa khớp.", "error");
      }
      if (newPassword === currentPassword) {
        return renderPasswordFeedback(400, "Mật khẩu mới phải khác mật khẩu hiện tại.", "error");
      }

      const result = await authService.changePassword(req.user._id, currentPassword, newPassword);
      if (!result.ok) {
        if (result.reason === "NOT_FOUND") {
          return res.status(404).type("text/plain").send("Không tìm thấy tài khoản Organizer.");
        }
        return renderPasswordFeedback(400, "Mật khẩu hiện tại không chính xác.", "error");
      }

      setSessionCookie(res, jwt.sign(req.user._id));
      await Notification.create({
        recipient: req.user._id,
        type: "security",
        message: "Mật khẩu tài khoản ban tổ chức vừa được cập nhật."
      }).catch(() => {});

      return renderPasswordFeedback(200, "Mật khẩu đã được cập nhật thành công.", "success");
    } catch (error) {
      next(error);
    }
  }
};
