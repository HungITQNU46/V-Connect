const crypto = require("crypto");
const Contribution = require("../models/Contribution");
const paths = require("../utils/routePaths");
const paymentGateway = require("../utils/paymentGateway");
const { confirmContributionRecord, extractPaymentCode } = require("../utils/donationReconcile");

function formatMoneyVi(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString("vi-VN")}đ`;
}

function formatDateTimeVi(date) {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function vnpResponseMessage(code) {
  const map = {
    "00": "Giao dịch thành công",
    "07": "Trừ tiền thành công nhưng giao dịch đang được kiểm tra",
    "09": "Thẻ/Tài khoản chưa đăng ký dịch vụ Internet Banking",
    "10": "Xác thực thông tin thẻ/tài khoản sai quá 3 lần",
    "11": "Đã hết hạn chờ thanh toán",
    "12": "Thẻ/Tài khoản đang bị khóa",
    "13": "Sai mật khẩu xác thực giao dịch (OTP)",
    "24": "Người dùng đã hủy giao dịch thanh toán",
    "51": "Tài khoản không đủ số dư để thực hiện giao dịch",
    "65": "Tài khoản đã vượt quá hạn mức giao dịch trong ngày",
    "75": "Ngân hàng thanh toán đang bảo trì",
    "79": "Nhập sai mật khẩu thanh toán quá số lần quy định"
  };
  return map[String(code || "")] || "Giao dịch thanh toán chưa hoàn tất";
}

module.exports = {
  /**
   * Trang Cổng thanh toán VNPay Sandbox tích hợp sẵn (chỉ chạy khi chưa gắn VNP_TMN_CODE thật)
   * Dùng chính chữ ký HMAC-SHA512 chuẩn VNPay để kiểm thử toàn luồng tự động 100%.
   */
  async sandboxCheckoutPage(req, res, next) {
    try {
      const valid = paymentGateway.verifyVnpayQuery(req.query, paymentGateway.getSandboxSecret());
      if (!valid) {
        return res.status(400).render("volunteers/payment-result", {
          title: "Phiên thanh toán không hợp lệ",
          success: false,
          providerLabel: "Cổng VNPay Sandbox",
          message: "Chữ ký xác thực phiên thanh toán không hợp lệ hoặc đã hết hạn.",
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      const txnRef = String(req.query.vnp_TxnRef || "").trim().toUpperCase();
      const amount = Math.round((Number(req.query.vnp_Amount) || 0) / 100);
      const contribution = await Contribution.findOne({ paymentCode: txnRef })
        .populate("campaign", "title bankName bankCode accountNumber accountName")
        .populate("organizer", "organizationName name")
        .lean();

      if (!contribution) {
        return res.status(404).render("volunteers/payment-result", {
          title: "Không tìm thấy giao dịch",
          success: false,
          providerLabel: "Cổng VNPay Sandbox",
          message: "Không tìm thấy khoản quyên góp tương ứng với mã giao dịch này.",
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      if (contribution.status === "confirmed") {
        return res.render("volunteers/payment-result", {
          title: "Thanh toán đã hoàn tất",
          success: true,
          providerLabel: "Cổng VNPay Sandbox",
          message: "Khoản quyên góp này đã được tự động xác nhận trước đó.",
          contribution,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      return res.render("volunteers/payment-sandbox", {
        title: `Thanh toán VNPay Sandbox · ${txnRef}`,
        txnRef,
        amount,
        orderInfo: String(req.query.vnp_OrderInfo || `Ung ho ${txnRef}`),
        contribution,
        error: req.query.err ? String(req.query.err) : "",
        formatMoneyVi
      });
    } catch (error) {
      return next(error);
    }
  },

  async sandboxCheckoutConfirm(req, res, next) {
    try {
      const txnRef = String(req.body.txnRef || "").trim().toUpperCase();
      const action = String(req.body.action || "pay");
      const bankCode = String(req.body.bankCode || "NCB").trim().toUpperCase().slice(0, 20);
      const method = String(req.body.method || "card");
      const otp = String(req.body.otp || "").trim();

      const contribution = await Contribution.findOne({ paymentCode: txnRef }).lean();
      if (!contribution) {
        return res.status(404).render("volunteers/payment-result", {
          title: "Không tìm thấy giao dịch",
          success: false,
          providerLabel: "Cổng VNPay Sandbox",
          message: "Không tìm thấy khoản quyên góp cần thanh toán.",
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      const isCancel = action === "cancel";
      if (!isCancel && method === "card" && otp !== "123456") {
        const retryUrl = paymentGateway.createVnpayCheckoutUrl({
          req,
          paymentCode: txnRef,
          amount: contribution.amount,
          orderInfo: `Ung ho ${txnRef}`,
          forceLocalSandbox: true
        }).checkoutUrl;
        return res.redirect(`${retryUrl}&err=${encodeURIComponent("Mã OTP test VNPay là 123456. Vui lòng nhập đúng 123456 để hoàn tất.")}`);
      }

      const now = new Date();
      const vn = new Date(now.getTime() + 7 * 60 * 60 * 1000);
      const pad = (n) => String(n).padStart(2, "0");
      const payDate =
        `${vn.getUTCFullYear()}${pad(vn.getUTCMonth() + 1)}${pad(vn.getUTCDate())}` +
        `${pad(vn.getUTCHours())}${pad(vn.getUTCMinutes())}${pad(vn.getUTCSeconds())}`;

      const callbackParams = {
        vnp_TmnCode: "VCONNECT_DEMO",
        vnp_Amount: Math.round(Number(contribution.amount) || 0) * 100,
        vnp_BankCode: method === "qr" ? "VNPAYQR" : bankCode || "NCB",
        vnp_BankTranNo: isCancel ? "" : `VNP${Date.now().toString().slice(-8)}`,
        vnp_CardType: method === "qr" ? "QRCODE" : "ATM",
        vnp_OrderInfo: `Ung ho ${txnRef}`,
        vnp_PayDate: payDate,
        vnp_ResponseCode: isCancel ? "24" : "00",
        vnp_TransactionNo: isCancel ? "0" : `${Date.now().toString().slice(-8)}${crypto.randomInt(10, 99)}`,
        vnp_TransactionStatus: isCancel ? "02" : "00",
        vnp_TxnRef: txnRef
      };

      const { signData, secureHash } = paymentGateway.signVnpayParams(
        callbackParams,
        paymentGateway.getSandboxSecret()
      );
      return res.redirect(`/api/payments/vnpay/return?${signData}&vnp_SecureHash=${secureHash}`);
    } catch (error) {
      return next(error);
    }
  },

  /**
   * VNPay Return URL — Xác thực chữ ký HMAC-SHA512, tự động xác nhận đóng góp 100% và trả về trang kết quả.
   */
  async vnpayReturn(req, res, next) {
    try {
      const valid = paymentGateway.verifyVnpayQuery(req.query);
      const txnRef = String(req.query.vnp_TxnRef || "").trim().toUpperCase();
      const responseCode = String(req.query.vnp_ResponseCode || "");
      const transactionStatus = String(req.query.vnp_TransactionStatus || responseCode);
      const vnpAmount = Math.round((Number(req.query.vnp_Amount) || 0) / 100);
      const bankCode = String(req.query.vnp_BankCode || "").trim().toUpperCase();
      const transactionNo = String(req.query.vnp_TransactionNo || req.query.vnp_BankTranNo || "").trim();

      if (!valid) {
        return res.status(400).render("volunteers/payment-result", {
          title: "Xác thực chữ ký thất bại",
          success: false,
          providerLabel: "Cổng thanh toán VNPay",
          message: "Chữ ký bảo mật (HMAC-SHA512) từ VNPay không hợp lệ. Giao dịch không được ghi nhận.",
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      const contribution = await Contribution.findOne({ paymentCode: txnRef })
        .populate("campaign", "title bankName bankCode accountNumber accountName")
        .populate("organizer", "organizationName name");

      if (!contribution) {
        return res.status(404).render("volunteers/payment-result", {
          title: "Không tìm thấy giao dịch",
          success: false,
          providerLabel: "Cổng thanh toán VNPay",
          message: `Không tìm thấy khoản quyên góp với mã ${txnRef}.`,
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      const isSuccess = responseCode === "00" && transactionStatus === "00";
      if (isSuccess) {
        if (contribution.status !== "confirmed") {
          if (bankCode) {
            contribution.bankCode = bankCode;
            if (!contribution.bankName) contribution.bankName = bankCode === "VNPAYQR" ? "VNPAY-QR" : bankCode;
          }
          contribution.deliveryMethod = "Cổng thanh toán trực tuyến VNPay";
          await confirmContributionRecord(contribution, {
            source: "vnpay",
            bankTransactionId: transactionNo ? `VNP-${transactionNo}` : `VNP-${Date.now()}`,
            actualAmount: vnpAmount >= 1000 ? vnpAmount : contribution.amount,
            organizerNote: `Tự động xác nhận 100% qua cổng VNPay${bankCode ? ` (${bankCode})` : ""}${transactionNo ? ` · Mã GD: ${transactionNo}` : ""}`
          });
        }

        const refreshed = await Contribution.findById(contribution._id)
          .populate("campaign", "title bankName bankCode accountNumber accountName raisedAmount targetAmount")
          .populate("organizer", "organizationName name")
          .lean();

        return res.render("volunteers/payment-result", {
          title: "Quyên góp thành công · V-CONNECT",
          success: true,
          providerLabel: "Cổng thanh toán VNPay",
          message: "Giao dịch đã được cổng thanh toán tự động xác nhận, cộng ngay vào tiến độ chiến dịch và lưu vào Lịch sử quyên góp của bạn.",
          contribution: refreshed || contribution.toObject(),
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      // Giao dịch bị hủy hoặc không thành công
      if (contribution.status === "pending" && responseCode === "24") {
        contribution.status = "cancelled";
        contribution.organizerNote = "Người dùng đã hủy thanh toán trên cổng VNPay";
        await contribution.save();
      }

      return res.render("volunteers/payment-result", {
        title: "Thanh toán chưa hoàn tất",
        success: false,
        providerLabel: "Cổng thanh toán VNPay",
        message: `${vnpResponseMessage(responseCode)} (mã ${responseCode || "ERR"}).`,
        contribution: contribution.toObject(),
        backUrl: `${paths.volunteer.home}#tiep-suc`,
        historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
        formatMoneyVi,
        formatDateTimeVi
      });
    } catch (error) {
      return next(error);
    }
  },

  /**
   * VNPay Server-to-Server IPN URL (chuẩn VNPay 2.1.0)
   */
  async vnpayIpn(req, res) {
    try {
      const valid = paymentGateway.verifyVnpayQuery(req.query);
      if (!valid) {
        return res.status(200).json({ RspCode: "97", Message: "Invalid Checksum" });
      }

      const txnRef = String(req.query.vnp_TxnRef || "").trim().toUpperCase();
      const responseCode = String(req.query.vnp_ResponseCode || "");
      const vnpAmount = Math.round((Number(req.query.vnp_Amount) || 0) / 100);
      const transactionNo = String(req.query.vnp_TransactionNo || "").trim();
      const bankCode = String(req.query.vnp_BankCode || "").trim().toUpperCase();

      const contribution = await Contribution.findOne({ paymentCode: txnRef }).populate("campaign", "title");
      if (!contribution) {
        return res.status(200).json({ RspCode: "01", Message: "Order not found" });
      }
      if (vnpAmount !== Math.round(Number(contribution.amount) || 0)) {
        return res.status(200).json({ RspCode: "04", Message: "Invalid amount" });
      }
      if (contribution.status === "confirmed") {
        return res.status(200).json({ RspCode: "02", Message: "Order already confirmed" });
      }

      if (responseCode === "00") {
        contribution.deliveryMethod = "Cổng thanh toán trực tuyến VNPay";
        await confirmContributionRecord(contribution, {
          source: "vnpay",
          bankTransactionId: transactionNo ? `VNP-${transactionNo}` : `VNP-${Date.now()}`,
          actualAmount: vnpAmount,
          organizerNote: `IPN VNPay tự động xác nhận${bankCode ? ` (${bankCode})` : ""}`
        });
      }

      return res.status(200).json({ RspCode: "00", Message: "Confirm Success" });
    } catch (error) {
      console.error("[VNPay IPN] Error:", error);
      return res.status(200).json({ RspCode: "99", Message: "Unknown error" });
    }
  },

  /**
   * PayOS Return URL — Kiểm tra trực tiếp trạng thái với PayOS API v2 nếu cần và tự xác nhận.
   */
  async payosReturn(req, res, next) {
    try {
      const code = String(req.query.code || "").trim().toUpperCase();
      const orderCode = String(req.query.orderCode || "").trim();
      const isCancelled = String(req.query.cancel || "") === "true" || String(req.query.status || "").toUpperCase() === "CANCELLED";

      const contribution = await Contribution.findOne(
        code ? { paymentCode: code } : { bankTransactionId: `PAYOS-${orderCode}` }
      )
        .populate("campaign", "title bankName bankCode accountNumber accountName raisedAmount targetAmount")
        .populate("organizer", "organizationName name");

      if (!contribution) {
        return res.status(404).render("volunteers/payment-result", {
          title: "Không tìm thấy giao dịch",
          success: false,
          providerLabel: "Cổng thanh toán PayOS",
          message: "Không tìm thấy bản ghi quyên góp tương ứng.",
          contribution: null,
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      if (isCancelled) {
        if (contribution.status === "pending") {
          contribution.status = "cancelled";
          contribution.organizerNote = "Người dùng đã hủy thanh toán trên cổng PayOS";
          await contribution.save();
        }
        return res.render("volunteers/payment-result", {
          title: "Đã hủy thanh toán",
          success: false,
          providerLabel: "Cổng thanh toán PayOS",
          message: "Bạn đã hủy phiên thanh toán trên cổng PayOS.",
          contribution: contribution.toObject(),
          backUrl: `${paths.volunteer.home}#tiep-suc`,
          historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
          formatMoneyVi,
          formatDateTimeVi
        });
      }

      // Xác minh trực tiếp với máy chủ PayOS nếu webhook chưa kịp về
      const cfg = paymentGateway.getGatewayStatus(req);
      if (contribution.status !== "confirmed" && cfg.hasPayos && orderCode) {
        try {
          const checkRes = await fetch(`https://api-merchant.payos.vn/v2/payment-requests/${encodeURIComponent(orderCode)}`, {
            headers: {
              "x-client-id": cfg.payosClientId,
              "x-api-key": cfg.payosApiKey
            }
          });
          const checkJson = await checkRes.json().catch(() => null);
          if (checkRes.ok && checkJson?.code === "00" && checkJson?.data?.status === "PAID") {
            contribution.deliveryMethod = "Cổng thanh toán trực tuyến PayOS";
            await confirmContributionRecord(contribution, {
              source: "payos",
              bankTransactionId: `PAYOS-${orderCode}`,
              actualAmount: Number(checkJson.data.amountPaid || checkJson.data.amount) || contribution.amount,
              organizerNote: `Tự động xác nhận 100% qua cổng PayOS (Đơn #${orderCode})`
            });
          }
        } catch (err) {
          console.warn("[PayOS Return Verify] Warning:", err.message);
        }
      }

      const refreshed = await Contribution.findById(contribution._id)
        .populate("campaign", "title bankName bankCode accountNumber accountName raisedAmount targetAmount")
        .populate("organizer", "organizationName name")
        .lean();

      const paid = refreshed?.status === "confirmed";
      return res.render("volunteers/payment-result", {
        title: paid ? "Quyên góp thành công · V-CONNECT" : "Đang xử lý thanh toán",
        success: paid,
        providerLabel: "Cổng thanh toán PayOS",
        message: paid
          ? "PayOS đã tự động xác nhận khoản quyên góp của bạn, cộng tiến độ chiến dịch và lưu vào Lịch sử quyên góp."
          : "Hệ thống đang chờ PayOS xác nhận thanh toán. Trạng thái sẽ tự cập nhật trong Lịch sử quyên góp.",
        contribution: refreshed || contribution.toObject(),
        backUrl: `${paths.volunteer.home}#tiep-suc`,
        historyUrl: `${paths.volunteer.home}#lich-su-quyen-gop`,
        formatMoneyVi,
        formatDateTimeVi
      });
    } catch (error) {
      return next(error);
    }
  },

  /**
   * PayOS Webhook — Tự động xác nhận 100% khi PayOS báo thanh toán thành công
   */
  async payosWebhook(req, res) {
    try {
      const body = req.body || {};
      // PayOS gửi request test kết nối lúc bấm "Lưu Webhook"
      if (body.code === "00" && body.data?.orderCode === 123) {
        return res.status(200).json({ success: true, message: "PayOS webhook test OK" });
      }

      if (!paymentGateway.verifyPayosWebhookSignature(body)) {
        return res.status(401).json({ success: false, error: "Chữ ký PayOS Webhook không hợp lệ." });
      }

      const data = body.data || {};
      const orderCode = String(data.orderCode || "").trim();
      const paymentCode = extractPaymentCode(data.description || "");
      const amount = Math.round(Number(data.amount) || 0);

      if (body.code !== "00" || amount <= 0) {
        return res.status(200).json({ success: true, skipped: true });
      }

      const query = [];
      if (paymentCode) query.push({ paymentCode, kind: "money" });
      if (orderCode) query.push({ bankTransactionId: `PAYOS-${orderCode}`, kind: "money" });
      if (!query.length) {
        return res.status(200).json({ success: true, skipped: true });
      }

      const contribution = await Contribution.findOne({ $or: query }).populate("campaign", "title");
      if (!contribution || contribution.status === "confirmed") {
        return res.status(200).json({ success: true, matched: false });
      }

      contribution.deliveryMethod = "Cổng thanh toán trực tuyến PayOS";
      await confirmContributionRecord(contribution, {
        source: "payos",
        bankTransactionId: data.reference ? `PAYOS-${data.reference}` : `PAYOS-${orderCode || Date.now()}`,
        actualAmount: amount,
        organizerNote: `Tự động xác nhận qua Webhook PayOS (Đơn #${orderCode})`
      });

      return res.status(200).json({ success: true, matched: true });
    } catch (error) {
      console.error("[PayOS Webhook] Error:", error);
      return res.status(500).json({ success: false, error: "Lỗi xử lý PayOS Webhook." });
    }
  }
};
