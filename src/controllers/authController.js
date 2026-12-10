const authService = require("../services/authService");
const User = require("../models/User");
const jwt = require("../utils/jwt");
const paths = require("../utils/routePaths");

function dashboardPath(role) {
  if (role === "admin") return paths.admin.home;
  if (role === "organizer") return paths.organizer.home;
  return paths.volunteer.home;
}

function setSessionCookie(res, token) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `vconnect_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${jwt.SESSION_DURATION_SECONDS}${secure}`
  );
}

module.exports = {
  loginPage(req, res) {
    if (req.user) return res.redirect(dashboardPath(req.user.role));
    return res.render("auth/login");
  },

  async login(req, res, next) {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      const password = String(req.body.password || "");
      const selectedRole = String(req.body.role || "").trim();
      if (!email || !password || password.length > 256) {
        return res.status(400).render("auth/login", { error: "Vui lòng nhập email và mật khẩu." });
      }

      const user = await authService.login(email, password);
      if (!user) {
        return res.status(401).render("auth/login", { error: "Email hoặc mật khẩu không chính xác." });
      }
      if (user.isActive === false) {
        return res.status(403).render("auth/login", {
          error: user.lockReason
            ? `Tài khoản đã bị tạm khóa bởi quản trị viên (${user.lockReason}).`
            : "Tài khoản của bạn hiện đang bị tạm khóa bởi quản trị viên."
        });
      }
      if (
        user.role !== "admin" &&
        selectedRole &&
        ["volunteer", "organizer", "admin"].includes(selectedRole) &&
        user.role !== selectedRole
      ) {
        return res.status(401).render("auth/login", { error: "Vai trò đăng nhập không khớp với tài khoản." });
      }

      await User.updateOne(
        { _id: user._id },
        { $set: { isOnline: true, lastActiveAt: new Date() } }
      ).catch(() => {});

      setSessionCookie(res, jwt.sign(user._id));
      return res.redirect(dashboardPath(user.role));
    } catch (error) {
      next(error);
    }
  },

  registerPage(req, res) {
    if (req.user) return res.redirect(dashboardPath(req.user.role));
    return res.render("auth/register");
  },

  async register(req, res, next) {
    try {
      const { name, email, password, confirmPassword, role, organizationName, phone } = req.body;
      const normalizedEmail = String(email || "").trim().toLowerCase();
      const allowedRole = role === "organizer" ? "organizer" : role === "volunteer" ? "volunteer" : null;
      if (
        !String(name || "").trim() ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        String(password || "").length < 8 || String(password || "").length > 256 ||
        password !== confirmPassword ||
        !allowedRole ||
        !req.body.agreeToCreateAccount ||
        (allowedRole === "organizer" && (!String(organizationName || "").trim() || !String(phone || "").trim()))
      ) {
        return res.status(400).render("auth/register", {
          error: "Thông tin đăng ký chưa hợp lệ. Hãy kiểm tra các trường bắt buộc và mật khẩu."
        });
      }

      const user = await authService.register({
        name: String(name).trim(),
        email: normalizedEmail,
        password,
        role: allowedRole,
        organizationName: String(organizationName || "").trim(),
        phone: String(phone || "").trim()
      });
      await User.updateOne(
        { _id: user._id },
        { $set: { isOnline: true, lastActiveAt: new Date() } }
      ).catch(() => {});

      setSessionCookie(res, jwt.sign(user._id));
      return res.redirect(dashboardPath(user.role));
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).render("auth/register", { error: "Email này đã được đăng ký." });
      }
      next(error);
    }
  },

  async logout(req, res) {
    if (req.user && req.user._id) {
      await User.updateOne(
        { _id: req.user._id },
        { $set: { isOnline: false, lastActiveAt: new Date() } }
      ).catch(() => {});
    }
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.setHeader(
      "Set-Cookie",
      `vconnect_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
    );
    return res.redirect("/");
  }
};
