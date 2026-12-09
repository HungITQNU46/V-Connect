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
  { label: "Thông báo", href: "/organizer/notifications", icon: "bell" },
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
