const Notification = require("../models/Notification");
const Post = require("../models/Post");
const User = require("../models/User");

const PAGE_SIZE = 10;

const adminNav = [
  { label: "Tổng quan", href: "/admin", icon: "layout-dashboard" },
  { label: "Người dùng", href: "/admin/users", icon: "users-round" },
  { label: "Tổ chức", href: "/admin/organizations", icon: "building-2" },
  { label: "Chiến dịch", href: "/admin/campaigns", icon: "megaphone" },
  { label: "Báo cáo vi phạm", href: "/admin/reports", icon: "flag" },
  { label: "Nhật ký hoạt động", href: "/admin/activity", icon: "history" },
  { label: "Thông báo", href: "/admin/notifications", icon: "bell" },
  { label: "Thống kê", href: "/admin/analytics", icon: "chart-no-axes-column-increasing" }
];

const organizerNav = [
  { label: "Tổng quan", href: "/organizer", icon: "layout-dashboard" },
  { label: "Chiến dịch", href: "/organizer/campaigns", icon: "megaphone" },
  { label: "Đăng ký", href: "/organizer/registrations", icon: "clipboard-list" },
  { label: "Tình nguyện viên", href: "/organizer/volunteers", icon: "users-round" },
  { label: "Điểm danh", href: "/organizer/attendance", icon: "list-checks" },
  { label: "Quyên góp tiền", href: "/organizer/donations/money", icon: "hand-coins" },
  { label: "Hiện vật & kho", href: "/organizer/donations/items", icon: "boxes" },
  { label: "Phân bổ nguồn lực", href: "/organizer/resources", icon: "package-check" },
  { label: "Thu chi", href: "/organizer/finance", icon: "receipt" },
  { label: "Báo cáo", href: "/organizer/reports", icon: "chart-no-axes-column-increasing" },
  { label: "Cài đặt tổ chức", href: "/organizer/settings", icon: "settings-2" }
];

function renderDashboard(res, role, page, data = {}) {
  const nav = role === "admin" ? adminNav : organizerNav;
  return res.render("dashboard/layout", {
    title: data.title || page.title,
    role,
    user: res.req.user,
    nav,
    activePath: data.activePath || res.req.path,
    pageView: page.view,
    ...data
  });
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  async adminDashboard(req, res, next) {
    try {
      const [users, organizers, posts, notifications, recentUsers] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "organizer" }),
        Post.countDocuments(),
        Notification.countDocuments(),
        User.find().select("name email role createdAt").sort({ createdAt: -1 }).limit(6).lean()
      ]);
      return renderDashboard(res, "admin", {
        title: "Tổng quan quản trị",
        view: "pages/dashboard"
      }, {
        stats: [
          { label: "Tài khoản", value: users, icon: "users-round" },
          { label: "Tổ chức", value: organizers, icon: "building-2" },
          { label: "Bài viết", value: posts, icon: "files" },
          { label: "Thông báo", value: notifications, icon: "bell" }
        ],
        recentUsers
      });
    } catch (error) {
      next(error);
    }
  },

  async adminUsers(req, res, next) {
    try {
      const query = String(req.query.q || "").trim().slice(0, 100);
      const role = ["admin", "organizer", "volunteer"].includes(req.query.role) ? req.query.role : "";
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const filter = {};
      if (query) {
        const search = new RegExp(escapeRegex(query), "i");
        filter.$or = [{ name: search }, { email: search }, { organizationName: search }];
      }
      if (role) filter.role = role;
      const total = await User.countDocuments(filter);
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const currentPage = Math.min(page, pages);
      const users = await User.find(filter).select("name email role organizationName createdAt")
        .sort({ createdAt: -1 }).skip((currentPage - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean();
      return renderDashboard(res, "admin", { title: "Quản lý người dùng", view: "pages/users" }, {
        users,
        query,
        selectedRole: role,
        pagination: pagination(page, total, "/admin/users", { q: query, role }),
        total
      });
    } catch (error) {
      next(error);
    }
  },

  async adminOrganizations(req, res, next) {
    try {
      const query = String(req.query.q || "").trim().slice(0, 100);
      const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
      const filter = { role: "organizer" };
      if (query) {
        const search = new RegExp(escapeRegex(query), "i");
        filter.$or = [{ name: search }, { email: search }, { organizationName: search }];
      }
      const total = await User.countDocuments(filter);
      const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
      const currentPage = Math.min(page, pages);
      const organizations = await User.find(filter).select("name email phone organizationName createdAt")
        .sort({ createdAt: -1 }).skip((currentPage - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean();
      return renderDashboard(res, "admin", {
        title: "Quản lý tổ chức",
        view: "pages/organizations"
      }, {
        organizations, query, pagination: pagination(page, total, "/admin/organizations", { q: query }), total
      });
    } catch (error) {
      next(error);
    }
  },

  async adminNotifications(req, res, next) {
    try {
      const [notifications, total] = await Promise.all([
        Notification.find().populate("recipient", "name email").sort({ createdAt: -1 }).limit(50).lean(),
        Notification.countDocuments()
      ]);
      return renderDashboard(res, "admin", {
        title: "Thông báo hệ thống",
        view: "pages/notifications"
      }, { notifications, total });
    } catch (error) {
      next(error);
    }
  },

  async adminAnalytics(req, res, next) {
    try {
      const [users, organizers, volunteers, posts, notifications, unreadNotifications] = await Promise.all([
        User.countDocuments(),
        User.countDocuments({ role: "organizer" }),
        User.countDocuments({ role: "volunteer" }),
        Post.countDocuments(),
        Notification.countDocuments(),
        Notification.countDocuments({ isRead: false })
      ]);
      return renderDashboard(res, "admin", {
        title: "Báo cáo thống kê",
        view: "pages/analytics"
      }, { metrics: { users, organizers, volunteers, posts, notifications, unreadNotifications } });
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
      limitation: "Source hiện chưa có model, API hoặc quy trình nghiệp vụ cho mục này. Không có dữ liệu để hiển thị hay thao tác."
    });
  },

  async organizerDashboard(req, res, next) {
    try {
      const [postCount, notifications, recentPosts] = await Promise.all([
        Post.countDocuments({ author: req.user._id }),
        Notification.countDocuments({ recipient: req.user._id }),
        Post.find({ author: req.user._id }).select("content images createdAt")
          .sort({ createdAt: -1 }).limit(5).lean()
      ]);
      return renderDashboard(res, "organizer", {
        title: "Không gian tổ chức",
        view: "pages/organizer-dashboard"
      }, {
        postCount,
        notificationCount: notifications,
        recentPosts,
        accountName: req.user.name,
        accountOrganization: req.user.organizationName
      });
    } catch (error) {
      next(error);
    }
  },

  organizerUnavailable(title) {
    return (req, res) => renderDashboard(res, "organizer", {
      title,
      view: "pages/unavailable"
    }, {
      featureTitle: title,
      limitation: "Backend hiện chưa có model, API hoặc quy trình cho chức năng này. Trang không hiển thị dữ liệu mẫu và chưa gửi/lưu thao tác."
    });
  },

  organizerSettings(req, res) {
    return renderDashboard(res, "organizer", {
      title: "Cài đặt tổ chức",
      view: "pages/settings"
    }, { account: req.user, notice: null });
  },

  async updateOrganizerSettings(req, res, next) {
    try {
      const organizationName = String(req.body.organizationName || "").trim();
      const name = String(req.body.name || "").trim();
      const phone = String(req.body.phone || "").trim();
      if (!organizationName || !name || !phone || organizationName.length > 120 || name.length > 120 || phone.length > 30) {
        return renderDashboard(res.status(400), "organizer", {
          title: "Cài đặt tổ chức",
          view: "pages/settings"
        }, { account: req.user, notice: "Vui lòng nhập tên tổ chức, người đại diện và số điện thoại hợp lệ." });
      }
      const updateResult = await User.updateOne(
        { _id: req.user._id, role: "organizer" },
        { $set: { organizationName, name, phone } }
      );
      if (!updateResult.matchedCount) {
        return res.status(404).type("text/plain").send("Không tìm thấy tài khoản Organizer.");
      }
      const account = await User.findById(req.user._id).select("name email role organizationName phone");
      if (!account) {
        return res.status(404).type("text/plain").send("Không tìm thấy tài khoản Organizer.");
      }
      res.req.user = account;
      return renderDashboard(res, "organizer", {
        title: "Cài đặt tổ chức",
        view: "pages/settings"
      }, { account, notice: "Thông tin tổ chức đã được cập nhật." });
    } catch (error) {
      next(error);
    }
  }
};
