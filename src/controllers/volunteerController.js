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
    try {
      const campaignId = String(req.params.campaignId || "");
      const accounts = {
        "FUND-01": { accountName: "Quỹ tình nguyện V-CONNECT", accountNumber: "0123456789", bankName: "MB Bank" },
        "FUND-02": { accountName: "Quỹ tình nguyện V-CONNECT", accountNumber: "9876543210", bankName: "Vietcombank" },
        "FUND-03": { accountName: "Quỹ tình nguyện V-CONNECT", accountNumber: "1020304050", bankName: "VietinBank" }
      };
      const account = accounts[campaignId];
      if (!account) return res.status(404).send("Không tìm thấy mã QR quyên góp.");

      const payload = `2|99|${account.accountNumber}|${account.accountName}|${account.bankName}|0|V-CONNECT DONATION ${campaignId}`;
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
  }
};
