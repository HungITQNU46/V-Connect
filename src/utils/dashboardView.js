const paths = require("./routePaths");

const adminNav = [
  { label: "Thống kê tổng quan", href: paths.admin.home, icon: "chart-no-axes-column-increasing" },
  { label: "Người dùng & Tổ chức", href: paths.admin.users, icon: "users-round" },
  { label: "Kiểm duyệt & Chiến dịch", href: paths.admin.campaigns, icon: "shield-check" }
];

const organizerNav = [
  { label: "Tổng quan", href: paths.organizer.home, icon: "layout-dashboard" },
  { label: "Xác minh tổ chức", href: paths.organizer.verification, icon: "badge-check" },
  { label: "Hoạt động & Điều phối", href: paths.organizer.activities, icon: "megaphone" },
  { label: "Xét duyệt & Phân công", href: paths.organizer.assignments, icon: "clipboard-list" },
  { label: "Điểm danh & Nghiệm thu", href: paths.organizer.attendance, icon: "qr-code" },
  { label: "Chiến dịch Tiếp sức", href: paths.organizer.support, icon: "heart-handshake" },
  { label: "Thông báo", href: paths.organizer.notifications, icon: "bell" },
  { label: "Thống kê & Báo cáo", href: paths.organizer.reports, icon: "chart-no-axes-column-increasing" }
];

function formatDisplayName(value, fallback = "") {
  const raw = String(value || "").trim().replace(/\s+/g, " ");
  if (!raw) return fallback;
  // Nếu toàn bộ chuỗi là chữ thường (VD: "nguyen ngoc thanhkha"), viết hoa chữ cái đầu mỗi từ
  if (raw === raw.toLocaleLowerCase("vi-VN")) {
    return raw
      .split(" ")
      .map((word) => (word ? word.charAt(0).toLocaleUpperCase("vi-VN") + word.slice(1) : ""))
      .join(" ");
  }
  return raw;
}

function isSafeAvatarUrl(url) {
  const s = String(url || "").trim();
  if (!s) return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(s) || /^https?:\/\//i.test(s);
}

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
    formatDisplayName,
    isSafeAvatarUrl,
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
  formatDisplayName,
  isSafeAvatarUrl,
  renderDashboard,
  redirectWithFlash,
  readFlash
};
