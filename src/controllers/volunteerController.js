const mongoose = require("mongoose");
const QRCode = require("qrcode");
const Activity = require("../models/Activity");
const Registration = require("../models/Registration");
const paths = require("../utils/routePaths");
const { verifyQrTotpToken } = require("../utils/attendanceTotp");
const { formatDateVi, formatDisplayName } = require("../utils/dashboardView");

function isValidId(id) {
  return mongoose.Types.ObjectId.isValid(String(id || ""));
}

function isTokenMatch(expectedRaw, providedRaw) {
  const expected = String(expectedRaw || "").trim().toLowerCase();
  const provided = String(providedRaw || "").trim().toLowerCase();
  if (!expected || !provided) return false;
  return provided === expected;
}

module.exports = {
  dashboard(req, res) {
    return res.render("volunteers/dashboard", {
      title: "Trang tình nguyện viên | V-CONNECT",
      user: req.user
    });
  },

  async qrCheckInPage(req, res, next) {
    try {
      const activityId = String(req.query.a || "").trim();
      const token = String(req.query.t || "").trim();
      const notice = String(req.query.notice || "").trim();
      const noticeType = req.query.noticeType === "error" ? "error" : "success";

      if (!isValidId(activityId) || !token) {
        return res.status(400).render("volunteers/qr-checkin", {
          user: req.user || null,
          activity: null,
          organizerName: "",
          registration: null,
          token: "",
          notice,
          noticeType,
          loginRedirectUrl: paths.auth.login,
          invalidReason: "Đường dẫn QR điểm danh không hợp lệ hoặc thiếu mã xác thực.",
          formatDateVi
        });
      }

      const activity = await Activity.findById(activityId)
        .populate("organizer", "name organizationName")
        .lean();

      const qrCheck = activity
        ? verifyQrTotpToken(activity.attendanceToken, activity._id, token)
        : { valid: false, reason: "INVALID" };

      if (!activity || !qrCheck.valid) {
        const reasonMsg = qrCheck.reason === "EXPIRED"
          ? "Mã QR điểm danh động đã hết hiệu lực (tự động đổi mỗi 30 giây để chống chụp ảnh gửi hộ). Vui lòng quét trực tiếp mã QR mới nhất trên màn hình Ban tổ chức."
          : "Mã QR điểm danh không đúng hoặc Ban tổ chức đã làm mới mã QR mới. Vui lòng quét lại mã QR mới nhất.";
        return res.status(400).render("volunteers/qr-checkin", {
          user: req.user || null,
          activity: null,
          organizerName: "",
          registration: null,
          token: "",
          notice,
          noticeType,
          loginRedirectUrl: paths.auth.login,
          invalidReason: reasonMsg,
          formatDateVi
        });
      }

      const organizerName = formatDisplayName(
        (activity.organizer && (activity.organizer.organizationName || activity.organizer.name)) || "Ban tổ chức"
      );

      let registration = null;
      if (req.user && req.user.role === "volunteer") {
        registration = await Registration.findOne({
          activity: activity._id,
          volunteer: req.user._id
        }).lean();
      }

      const selfUrl = `${paths.publicApi.qrAttendance}?a=${encodeURIComponent(activityId)}&t=${encodeURIComponent(token)}`;
      return res.render("volunteers/qr-checkin", {
        user: req.user || null,
        activity,
        organizerName,
        registration,
        token,
        notice,
        noticeType,
        loginRedirectUrl: `${paths.auth.login}?next=${encodeURIComponent(selfUrl)}`,
        invalidReason: "",
        formatDateVi
      });
    } catch (error) {
      return next(error);
    }
  },

  async qrCheckInSubmit(req, res, next) {
    try {
      const activityId = String(req.body.a || "").trim();
      const token = String(req.body.t || "").trim();
      const action = req.body.action === "checkout" ? "checkout" : "checkin";
      const baseRedirect = `${paths.publicApi.qrAttendance}?a=${encodeURIComponent(activityId)}&t=${encodeURIComponent(token)}`;

      if (!req.user) {
        return res.redirect(`${paths.auth.login}?next=${encodeURIComponent(baseRedirect)}`);
      }
      if (req.user.role !== "volunteer") {
        return res.redirect(`${baseRedirect}&noticeType=error&notice=${encodeURIComponent("Chỉ tài khoản Tình nguyện viên mới có thể điểm danh bằng QR.")}`);
      }
      if (!isValidId(activityId) || !token) {
        return res.redirect(`${paths.publicApi.qrAttendance}?noticeType=error&notice=${encodeURIComponent("Mã QR điểm danh không hợp lệ.")}`);
      }

      const activity = await Activity.findById(activityId).lean();
      const qrCheck = activity
        ? verifyQrTotpToken(activity.attendanceToken, activity._id, token)
        : { valid: false, reason: "INVALID" };
      if (!activity || !qrCheck.valid) {
        const errMsg = qrCheck.reason === "EXPIRED"
          ? "Mã QR điểm danh động đã hết hiệu lực (tự động đổi mỗi 30 giây). Vui lòng quét lại mã QR mới nhất trên màn hình Ban tổ chức."
          : "Mã QR điểm danh không hợp lệ hoặc đã hết hiệu lực.";
        return res.redirect(`${baseRedirect}&noticeType=error&notice=${encodeURIComponent(errMsg)}`);
      }

      const registration = await Registration.findOne({
        activity: activity._id,
        volunteer: req.user._id,
        status: { $in: ["approved", "completed"] }
      });
      if (!registration) {
        return res.redirect(`${baseRedirect}&noticeType=error&notice=${encodeURIComponent("Hồ sơ của bạn cần được Ban tổ chức duyệt trước khi điểm danh.")}`);
      }

      const now = new Date();
      if (action === "checkin") {
        registration.checkedInAt = registration.checkedInAt || now;
        registration.attendanceMode = "qr";
      } else {
        registration.checkedInAt = registration.checkedInAt || now;
        registration.checkedOutAt = now;
        registration.attendanceMode = "qr";
        const diffHours = Math.max(0.5, Math.round(((now - registration.checkedInAt) / 3600000) * 10) / 10);
        if (!registration.verifiedHours) registration.verifiedHours = diffHours;
      }
      await registration.save();

      const msg =
        action === "checkin"
          ? `Check-in bằng QR thành công lúc ${now.toLocaleTimeString("vi-VN")}!`
          : `Check-out bằng QR thành công lúc ${now.toLocaleTimeString("vi-VN")}!`;
      return res.redirect(`${baseRedirect}&noticeType=success&notice=${encodeURIComponent(msg)}`);
    } catch (error) {
      return next(error);
    }
  },

  async attendanceQr(req, res, next) {
    try {
      const activityId = String(req.params.activityId || "");
      if (!["ACT-01", "ACT-02", "ACT-03"].includes(activityId)) {
        return res.status(404).send("Không tìm thấy mã điểm danh.");
      }

      const payload = JSON.stringify({
        type: "V-CONNECT_ATTENDANCE",
        activityId,
        createdAt: new Date().toISOString()
      });
      const png = await QRCode.toBuffer(payload, {
        type: "png",
        width: 360,
        margin: 2,
        errorCorrectionLevel: "M"
      });

      res.set("Content-Type", "image/png");
      res.set("Cache-Control", "no-store");
      return res.send(png);
    } catch (error) {
      return next(error);
    }
  },

  async donationQr(req, res) {
    return res.status(503).type("text/plain").send(
      "Chưa cấu hình phương thức nhận tiền. Vui lòng liên hệ ban tổ chức."
    );
  }
};
