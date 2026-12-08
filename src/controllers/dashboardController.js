const Notification = require("../models/Notification");
const Post = require("../models/Post");
const User = require("../models/User");
const authService = require("../services/authService");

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
  { label: "Hoạt động & Điều phối", href: "/organizer/activities", icon: "megaphone" },
  { label: "Xét duyệt & Phân công", href: "/organizer/assignments", icon: "clipboard-list" },
  { label: "Điểm danh & Nghiệm thu", href: "/organizer/attendance", icon: "qr-code" },
  { label: "Chiến dịch Tiếp sức", href: "/organizer/support", icon: "heart-handshake" },
  { label: "Thống kê & Báo cáo", href: "/organizer/reports", icon: "chart-no-axes-column-increasing" }
];

function renderDashboard(res, role, page, data = {}) {
  const nav = role === "admin" ? adminNav : organizerNav;
  const fullPath = `${res.req.baseUrl || ""}${res.req.path === "/" ? "" : res.req.path}` || "/";
  return res.render("dashboard/layout", {
    title: data.title || page.title,
    role,
    user: res.req.user,
    nav,
    activePath: data.activePath || fullPath,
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

  organizerUnavailable(title, options = {}) {
    return (req, res) => renderDashboard(res, "organizer", {
      title,
      view: "pages/unavailable"
    }, {
      featureTitle: title,
      featureSubtitle: options.subtitle || "Trang thuộc phạm vi giao diện quản lý V-CONNECT.",
      features: options.features || [],
      limitation: "Backend hiện chưa có model, API hoặc quy trình cho chức năng này. Trang không hiển thị dữ liệu mẫu và chưa gửi/lưu thao tác."
    });
  },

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

      return renderPasswordFeedback(200, "Mật khẩu đã được cập nhật thành công.", "success");
    } catch (error) {
      next(error);
    }
  }
};
