const authService = require("../services/authService");
const User = require("../models/User");
const jwt = require("../utils/jwt");
const mailer = require("../utils/mailer");
const paths = require("../utils/routePaths");

function dashboardPath(userOrRole) {
  const role = typeof userOrRole === "string" ? userOrRole : userOrRole?.role;
  if (role === "admin") return paths.admin.home;
  if (role === "organizer") {
    if (typeof userOrRole === "object" && userOrRole?.organizationStatus === "unverified") {
      return paths.organizer.verification;
    }
    return paths.organizer.home;
  }
  return paths.volunteer.home;
}

function sanitizeNextUrl(raw) {
  const val = String(raw || "").trim();
  if (!val || !val.startsWith("/") || val.startsWith("//") || val.includes("\r") || val.includes("\n")) {
    return "";
  }
  return val.slice(0, 500);
}

function detectLogoutRole(req) {
  const explicit = String(req.query.role || req.body?.role || "").trim().toLowerCase();
  if (["volunteer", "organizer", "admin"].includes(explicit)) return explicit;
  const referer = String(req.headers.referer || "");
  if (referer.includes(paths.mount.admin)) return "admin";
  if (referer.includes(paths.mount.organizer)) return "organizer";
  if (referer.includes(paths.mount.volunteer)) return "volunteer";
  return "";
}

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || "";
  const value = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

module.exports = {
  loginPage(req, res) {
    const nextUrl = sanitizeNextUrl(req.query.next);
    return res.render("auth/login", { nextUrl });
  },

  async login(req, res, next) {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      const password = String(req.body.password || "");
      const selectedRole = String(req.body.role || "").trim();
      const nextUrl = sanitizeNextUrl(req.body.next || req.query.next);
      if (!email || !password || password.length > 256) {
        return res.status(400).render("auth/login", { error: "Vui lòng nhập email và mật khẩu.", nextUrl, prefillEmail: email, selectedRole });
      }

      const user = await authService.login(email, password);
      if (!user) {
        return res.status(401).render("auth/login", { error: "Email hoặc mật khẩu không chính xác.", nextUrl, prefillEmail: email, selectedRole });
      }
      if (user.isActive === false) {
        return res.status(403).render("auth/login", {
          error: user.lockReason
            ? `Tài khoản đã bị tạm khóa bởi quản trị viên (${user.lockReason}).`
            : "Tài khoản của bạn hiện đang bị tạm khóa bởi quản trị viên.",
          nextUrl,
          prefillEmail: email,
          selectedRole
        });
      }
      if (
        user.role !== "admin" &&
        selectedRole &&
        ["volunteer", "organizer", "admin"].includes(selectedRole) &&
        user.role !== selectedRole
      ) {
        return res.status(401).render("auth/login", { error: "Vai trò đăng nhập không khớp với tài khoản.", nextUrl, prefillEmail: email, selectedRole });
      }

      await User.updateOne(
        { _id: user._id },
        { $set: { isOnline: true, lastActiveAt: new Date() } }
      ).catch(() => {});

      jwt.setSessionCookie(res, jwt.sign(user._id), user.role);
      return res.redirect(nextUrl || dashboardPath(user));
    } catch (error) {
      next(error);
    }
  },

  registerPage(req, res) {
    if (req.user) return res.redirect(dashboardPath(req.user));
    return res.render("auth/register");
  },

  async register(req, res, next) {
    try {
      const { name, email, password, confirmPassword, role, organizationName, phone } = req.body;
      const normalizedEmail = String(email || "").trim().toLowerCase();
      const allowedRole = role === "organizer" ? "organizer" : role === "volunteer" ? "volunteer" : null;
      const old = {
        role: allowedRole || "volunteer",
        name: String(name || "").trim(),
        email: normalizedEmail,
        organizationName: String(organizationName || "").trim(),
        phone: String(phone || "").trim()
      };
      if (
        !old.name ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) ||
        String(password || "").length < 8 || String(password || "").length > 256 ||
        password !== confirmPassword ||
        !allowedRole ||
        !req.body.agreeToCreateAccount ||
        (allowedRole === "organizer" && (!old.organizationName || !old.phone))
      ) {
        return res.status(400).render("auth/register", {
          error: "Thông tin đăng ký chưa hợp lệ. Hãy kiểm tra các trường bắt buộc và mật khẩu.",
          old
        });
      }

      const user = await authService.register({
        name: old.name,
        email: normalizedEmail,
        password,
        role: allowedRole,
        organizationName: old.organizationName,
        phone: old.phone
      });

      await User.updateOne(
        { _id: user._id },
        { $set: { isOnline: true, lastActiveAt: new Date() } }
      ).catch(() => {});

      jwt.setSessionCookie(res, jwt.sign(user._id), user.role);
      return res.redirect(dashboardPath(user));
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).render("auth/register", {
          error: "Email này đã được đăng ký. Bạn chỉ cần đổi email khác rồi gửi lại.",
          old: {
            role: req.body.role === "organizer" ? "organizer" : "volunteer",
            name: String(req.body.name || "").trim(),
            email: String(req.body.email || "").trim().toLowerCase(),
            organizationName: String(req.body.organizationName || "").trim(),
            phone: String(req.body.phone || "").trim()
          }
        });
      }
      next(error);
    }
  },

  async logout(req, res) {
    const logoutRole = detectLogoutRole(req);
    let logoutUserId = req.user && req.user._id ? req.user._id : null;
    if (logoutRole) {
      const roleToken = readCookie(req, jwt.getCookieNameForRole(logoutRole));
      const parsed = roleToken ? jwt.verify(roleToken) : null;
      if (parsed && parsed.userId) logoutUserId = parsed.userId;
    }
    if (logoutUserId) {
      await User.updateOne(
        { _id: logoutUserId },
        { $set: { isOnline: false, lastActiveAt: new Date() } }
      ).catch(() => {});
    }
    jwt.clearSessionCookie(res, logoutRole);
    return res.redirect("/");
  },

  forgotPasswordPage(req, res) {
    if (req.user) return res.redirect(dashboardPath(req.user));
    return res.render("auth/forgot-password", {
      step: "request",
      email: String(req.query.email || "").trim()
    });
  },

  async forgotPassword(req, res, next) {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).render("auth/forgot-password", {
          step: "request",
          email,
          error: "Vui lòng nhập địa chỉ email hợp lệ."
        });
      }

      const result = await authService.createPasswordResetOtp(email);
      if (!result.ok) {
        if (result.reason === "LOCKED") {
          return res.status(403).render("auth/forgot-password", {
            step: "request",
            email,
            error: "Tài khoản này hiện đang bị tạm khóa bởi Quản trị viên nên không thể đặt lại mật khẩu."
          });
        }
        return res.status(404).render("auth/forgot-password", {
          step: "request",
          email,
          error: "Không tìm thấy tài khoản nào sử dụng địa chỉ email này."
        });
      }

      const mailResult = await mailer.sendPasswordResetOtp({
        to: result.user.email,
        name: result.user.name,
        otp: result.otp
      });

      if (mailResult.configured && !mailResult.delivered) {
        return res.status(502).render("auth/forgot-password", {
          step: "request",
          email,
          error: `Không thể gửi email xác nhận qua máy chủ thư (mã lỗi ${mailResult.status || "kết nối"}). Vui lòng kiểm tra cấu hình RESEND_API_KEY / MAIL_FROM trên Render.`
        });
      }

      return res.status(200).render("auth/forgot-password", {
        step: "verify",
        email,
        expiresAtMs: result.expiresAt.getTime(),
        success: mailResult.delivered
          ? `Đã gửi mã xác nhận (OTP) gồm 6 chữ số tới ${email}. Vui lòng nhập mã trong vòng 30 giây.`
          : `Mã xác nhận đặt lại mật khẩu cho ${email} đã được tạo (hiệu lực 30 giây).`,
        demoOtp: mailResult.delivered ? "" : result.otp
      });
    } catch (error) {
      next(error);
    }
  },

  async verifyResetOtp(req, res, next) {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      const otp = String(req.body.otp || "").trim();
      const expiresAtMs = Number.parseInt(req.body.expiresAtMs, 10) || 0;

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return res.status(400).render("auth/forgot-password", {
          step: "request",
          email,
          error: "Địa chỉ email không hợp lệ."
        });
      }
      if (!/^\d{6}$/.test(otp)) {
        return res.status(400).render("auth/forgot-password", {
          step: "verify",
          email,
          expiresAtMs,
          error: "Mã OTP phải gồm đúng 6 chữ số."
        });
      }

      const result = await authService.verifyPasswordResetOtp({ email, otp });
      if (!result.ok) {
        const msgMap = {
          NO_OTP: "Bạn chưa yêu cầu mã OTP hoặc mã đã được sử dụng. Vui lòng gửi lại mã mới.",
          LOCKED: "Tài khoản hiện đang bị tạm khóa bởi Quản trị viên.",
          EXPIRED: "Mã OTP đã hết hiệu lực sau 30 giây. Vui lòng yêu cầu gửi lại mã mới.",
          TOO_MANY_ATTEMPTS: "Bạn đã nhập sai mã OTP quá 5 lần. Vui lòng yêu cầu gửi lại mã mới.",
          INVALID_OTP: "Mã OTP không chính xác. Vui lòng kiểm tra và thử lại."
        };
        return res.status(400).render("auth/forgot-password", {
          step: result.reason === "INVALID_OTP" ? "verify" : "request",
          email,
          expiresAtMs: result.expiresAt ? new Date(result.expiresAt).getTime() : expiresAtMs,
          error: msgMap[result.reason] || "Không thể xác nhận mã OTP."
        });
      }

      return res.status(200).render("auth/forgot-password", {
        step: "reset",
        email,
        resetToken: result.resetToken,
        success: "Xác nhận mã OTP thành công! Vui lòng đặt mật khẩu mới cho tài khoản của bạn."
      });
    } catch (error) {
      next(error);
    }
  },

  resetPasswordPage(req, res) {
    if (req.user) return res.redirect(dashboardPath(req.user));
    return res.redirect(paths.auth.forgotPassword);
  },

  async resetPassword(req, res, next) {
    try {
      const email = String(req.body.email || "").trim().toLowerCase();
      const resetToken = String(req.body.resetToken || "").trim();
      const newPassword = String(req.body.newPassword || "");
      const confirmPassword = String(req.body.confirmPassword || "");

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !resetToken) {
        return res.status(400).render("auth/forgot-password", {
          step: "request",
          email,
          error: "Phiên đặt lại mật khẩu không hợp lệ hoặc đã hết hạn. Vui lòng xác nhận lại bằng mã OTP."
        });
      }
      if (newPassword.length < 8 || newPassword.length > 256) {
        return res.status(400).render("auth/forgot-password", {
          step: "reset",
          email,
          resetToken,
          error: "Mật khẩu mới phải có từ 8 đến 256 ký tự."
        });
      }
      if (newPassword !== confirmPassword) {
        return res.status(400).render("auth/forgot-password", {
          step: "reset",
          email,
          resetToken,
          error: "Mật khẩu nhập lại chưa khớp."
        });
      }

      const result = await authService.resetPasswordWithToken({ email, resetToken, newPassword });
      if (!result.ok) {
        const msgMap = {
          LOCKED: "Tài khoản hiện đang bị tạm khóa bởi Quản trị viên.",
          TOKEN_EXPIRED: "Phiên đặt lại mật khẩu đã hết hạn (5 phút). Vui lòng lấy mã OTP mới.",
          INVALID_TOKEN: "Phiên xác nhận OTP không hợp lệ. Vui lòng yêu cầu gửi lại mã mới."
        };
        return res.status(400).render("auth/forgot-password", {
          step: "request",
          email,
          error: msgMap[result.reason] || "Không thể đặt lại mật khẩu."
        });
      }

      return res.status(200).render("auth/login", {
        success: "Đặt lại mật khẩu thành công! Bạn đã có thể đăng nhập bằng mật khẩu mới.",
        prefillEmail: email
      });
    } catch (error) {
      next(error);
    }
  }
};
