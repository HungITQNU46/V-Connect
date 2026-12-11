const vietqr = require("./vietqr");

function cleanEnv(name) {
  return String(process.env[name] || "").trim().replace(/^["']|["']$/g, "");
}

/**
 * Đọc cấu hình Quỹ trung gian V-Connect (Kiểu 2) từ biến môi trường:
 * - PLATFORM_BANK_CODE / PLATFORM_BANK_BIN / PLATFORM_BANK_NAME (VD: VCB, MB, BIDV...)
 * - PLATFORM_ACCOUNT_NUMBER (STK nhận tiền Quỹ trung gian đã gắn SePay 1 lần duy nhất)
 * - PLATFORM_ACCOUNT_NAME (Tên chủ TK, mặc định "QUY TRUNG GIAN V-CONNECT")
 * - SEPAY_WEBHOOK_API_KEY (Khóa xác thực Webhook SePay)
 */
function getPlatformFundConfig() {
  const bankInput =
    cleanEnv("PLATFORM_BANK_CODE") ||
    cleanEnv("PLATFORM_BANK_BIN") ||
    cleanEnv("PLATFORM_BANK_NAME");
  const matchedBank = vietqr.findBank(bankInput);
  const bankBin = matchedBank
    ? matchedBank.bin
    : (/^\d{6}$/.test(bankInput) ? bankInput : "");
  const bankCode = matchedBank ? matchedBank.code : cleanEnv("PLATFORM_BANK_CODE").toUpperCase();
  const bankName = matchedBank
    ? matchedBank.shortName
    : (cleanEnv("PLATFORM_BANK_NAME") || bankCode);
  const accountNumber = vietqr.sanitizeAccountNumber(cleanEnv("PLATFORM_ACCOUNT_NUMBER"));
  const accountName = cleanEnv("PLATFORM_ACCOUNT_NAME") || "QUY TRUNG GIAN V-CONNECT";
  const webhookConfigured = Boolean(cleanEnv("SEPAY_WEBHOOK_API_KEY"));

  const enabled = Boolean(bankBin && accountNumber.length >= 6);
  const autoReady = Boolean(enabled && webhookConfigured);

  return {
    enabled,
    webhookConfigured,
    autoReady,
    bankBin,
    bankCode,
    bankName,
    accountNumber,
    accountName
  };
}

/**
 * Xác định tài khoản nhận chuyển khoản VietQR cho một chiến dịch:
 * - Nếu Quỹ trung gian V-Connect đã được Admin cấu hình (Kiểu 2): Mọi chiến dịch tự động
 *   nhận tiền qua Quỹ trung gian (SePay 1 lần duy nhất), còn STK trên chiến dịch là STK nhận giải ngân của BTC.
 * - Nếu Admin chưa gắn Quỹ trung gian: tự động dùng STK riêng trên chiến dịch (tương thích ngược 100%).
 */
function resolveReceivingBank(campaign) {
  const platform = getPlatformFundConfig();
  const camp = campaign || {};
  const organizerBank = {
    bankBin: camp.bankBin || "",
    bankCode: camp.bankCode || "",
    bankName: camp.bankName || "",
    accountNumber: camp.accountNumber || "",
    accountName: camp.accountName || ""
  };

  if (platform.enabled) {
    return {
      isPlatformEscrow: true,
      autoReady: platform.autoReady,
      webhookConfigured: platform.webhookConfigured,
      bankBin: platform.bankBin,
      bankCode: platform.bankCode,
      bankName: platform.bankName,
      accountNumber: platform.accountNumber,
      accountName: platform.accountName,
      disbursementBank: organizerBank
    };
  }

  return {
    isPlatformEscrow: false,
    autoReady: platform.webhookConfigured && Boolean(organizerBank.bankBin && organizerBank.accountNumber),
    webhookConfigured: platform.webhookConfigured,
    ...organizerBank,
    disbursementBank: organizerBank
  };
}

function getWebhookUrl(req) {
  const origin = String(
    process.env.APP_URL || (req ? `${req.protocol}://${req.get("host")}` : "https://v-connect.io.vn")
  ).replace(/\/+$/, "");
  return `${origin}/api/webhooks/sepay`;
}

module.exports = {
  getPlatformFundConfig,
  resolveReceivingBank,
  getWebhookUrl
};
