const QRCode = require("qrcode");

module.exports = {
  dashboard(req, res) {
    return res.render("volunteers/dashboard", {
      title: "Trang tình nguyện viên | V-CONNECT",
      user: req.user
    });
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

  async donationQr(req, res, next) {
    return res.status(503).type("text/plain").send(
      "Chưa cấu hình phương thức nhận tiền. Vui lòng liên hệ ban tổ chức."
    );
  }
};
