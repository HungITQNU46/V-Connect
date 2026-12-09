const paths = require("./routePaths");

const adminNav = [
  { label: "Tổng quan", href: paths.admin.home, icon: "layout-dashboard" },
  { label: "Người dùng", href: paths.admin.users, icon: "users-round" },
  { label: "Tổ chức", href: paths.admin.organizations, icon: "building-2" },
  { label: "Chiến dịch", href: paths.admin.campaigns, icon: "megaphone" },
  { label: "Báo cáo vi phạm", href: paths.admin.reports, icon: "flag" },
  { label: "Nhật ký hoạt động", href: paths.admin.activity, icon: "history" },
  { label: "Thông báo", href: paths.admin.notifications, icon: "bell" },
  { label: "Thống kê", href: paths.admin.analytics, icon: "chart-no-axes-column-increasing" }
];

const organizerNav = [
  { label: "Tổng quan", href: paths.organizer.home, icon: "layout-dashboard" },
  { label: "Hoạt động & Điều phối", href: paths.organizer.activities, icon: "megaphone" },
  { label: "Xét duyệt & Phân công", href: paths.organizer.assignments, icon: "clipboard-list" },
  { label: "Điểm danh & Nghiệm thu", href: paths.organizer.attendance, icon: "qr-code" },
  { label: "Chiến dịch Tiếp sức", href: paths.organizer.support, icon: "heart-handshake" },
  { label: "Thông báo", href: paths.organizer.notifications, icon: "bell" },
  { label: "Thống kê & Báo cáo", href: paths.organizer.reports, icon: "chart-no-axes-column-increasing" }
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
    paths,
    ...data
  });
}

function redirectWithFlash(res, basePath, type, message) {
  const separator = basePath.includes("?") ? "&" : "?";
  return res.redirect(`${basePath}${separator}noticeType=${encodeURIComponent(type)}&notice=${encodeURIComponent(message)}`);
}

function readFlash(req) {
  const notice = typeof req.query.notice === "string" ? req.query.notice.trim().slice(0, 300) : "";
  const noticeType = req.query.noticeType === "error" ? "error" : notice ? "success" : null;
  return { notice: notice || null, noticeType };
}

module.exports = {
  adminNav,
  organizerNav,
  renderDashboard,
  redirectWithFlash,
  readFlash
};
