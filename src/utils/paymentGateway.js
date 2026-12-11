const crypto = require("crypto");

function cleanEnv(name) {
  return String(process.env[name] || "").trim().replace(/^["']|["']$/g, "");
}

function getAppOrigin(req) {
  const fromEnv = cleanEnv("APP_URL");
  if (fromEnv) return fromEnv.replace(/\/+$/, "");
  if (req) return `${req.protocol}://${req.get("host")}`.replace(/\/+$/, "");
  return "http://localhost:3000";
}

function getClientIp(req) {
  const forwarded = String(req?.headers?.["x-forwarded-for"] || "").split(",")[0].trim();
  const raw = forwarded || req?.socket?.remoteAddress || req?.ip || "127.0.0.1";
  const clean = String(raw).replace(/^::ffff:/, "");
  return clean === "::1" || !clean ? "127.0.0.1" : clean;
}

function formatVietnamTimestamp(date = new Date()) {
  // VNPay yêu cầu thời gian GMT+7 định dạng YYYYMMDDHHmmss
  const vn = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${vn.getUTCFullYear()}` +
    `${pad(vn.getUTCMonth() + 1)}` +
    `${pad(vn.getUTCDate())}` +
    `${pad(vn.getUTCHours())}` +
    `${pad(vn.getUTCMinutes())}` +
    `${pad(vn.getUTCSeconds())}`
  );
}

function vnpEncode(val) {
  return encodeURIComponent(String(val ?? "")).replace(/%20/g, "+");
}

function getSandboxSecret() {
  const base = cleanEnv("VNP_HASH_SECRET") || cleanEnv("SESSION_SECRET") || "vconnect-vnpay-sandbox-demo-secret-key-2026";
  return crypto.createHash("sha256").update(`vnpay-sandbox:${base}`).digest("hex");
}

function getGatewayStatus(req) {
  const vnpTmnCode = cleanEnv("VNP_TMN_CODE");
  const vnpHashSecret = cleanEnv("VNP_HASH_SECRET");
  const vnpUrl = cleanEnv("VNP_URL") || "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";

  const payosClientId = cleanEnv("PAYOS_CLIENT_ID");
  const payosApiKey = cleanEnv("PAYOS_API_KEY");
  const payosChecksumKey = cleanEnv("PAYOS_CHECKSUM_KEY");

  const preferred = cleanEnv("PAYMENT_GATEWAY").toLowerCase();
  const hasVnpay = Boolean(vnpTmnCode && vnpHashSecret);
  const hasPayos = Boolean(payosClientId && payosApiKey && payosChecksumKey);

  let activeProvider = "vnpay_sandbox_local";
  let activeLabel = "VNPay Sandbox (Tích hợp sẵn)";

  if (preferred === "payos" && hasPayos) {
    activeProvider = "payos";
    activeLabel = "PayOS (VietQR Tự động)";
  } else if (preferred === "vnpay" && hasVnpay) {
    activeProvider = "vnpay";
    activeLabel = "VNPay Sandbox (Kết nối thật)";
  } else if (hasPayos) {
    activeProvider = "payos";
    activeLabel = "PayOS (VietQR Tự động)";
  } else if (hasVnpay) {
    activeProvider = "vnpay";
    activeLabel = "VNPay Sandbox (Kết nối thật)";
  }

  const origin = getAppOrigin(req);

  return {
    activeProvider,
    activeLabel,
    hasVnpay,
    hasPayos,
    isExternalGateway: hasVnpay || hasPayos,
    vnpTmnCode,
    vnpHashSecret,
    vnpUrl,
    payosClientId,
    payosApiKey,
    payosChecksumKey,
    vnpReturnUrl: `${origin}/api/payments/vnpay/return`,
    vnpIpnUrl: `${origin}/api/payments/vnpay/ipn`,
    payosReturnUrl: `${origin}/api/payments/payos/return`,
    payosWebhookUrl: `${origin}/api/payments/payos/webhook`
  };
}

/**
 * Ký chuỗi tham số chuẩn VNPay 2.1.0 (HMAC-SHA512)
 */
function signVnpayParams(params, secret) {
  const keys = Object.keys(params)
    .filter((k) => params[k] !== undefined && params[k] !== null && String(params[k]) !== "")
    .sort();
  const signData = keys.map((k) => `${vnpEncode(k)}=${vnpEncode(params[k])}`).join("&");
  const secureHash = crypto.createHmac("sha512", secret).update(Buffer.from(signData, "utf-8")).digest("hex");
  return { signData, secureHash };
}

function verifyVnpayQuery(query, secretOverride = "") {
  const raw = { ...(query || {}) };
  const providedHash = String(raw.vnp_SecureHash || "").trim().toLowerCase();
  delete raw.vnp_SecureHash;
  delete raw.vnp_SecureHashType;

  const isLocalSandbox = String(raw.vnp_TmnCode || "").toUpperCase() === "VCONNECT_DEMO";
  const secret = secretOverride || (isLocalSandbox ? getSandboxSecret() : cleanEnv("VNP_HASH_SECRET") || getSandboxSecret());

  if (!providedHash || !secret) return false;
  const { secureHash } = signVnpayParams(raw, secret);
  const bufA = Buffer.from(providedHash, "utf8");
  const bufB = Buffer.from(secureHash.toLowerCase(), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function createVnpayCheckoutUrl({ req, paymentCode, amount, orderInfo, bankCode = "", forceLocalSandbox = false }) {
  const cfg = getGatewayStatus(req);
  const origin = getAppOrigin(req);
  const useExternal = !forceLocalSandbox && cfg.hasVnpay;
  const now = new Date();
  const expire = new Date(now.getTime() + 15 * 60 * 1000);

  const vnpParams = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: useExternal ? cfg.vnpTmnCode : "VCONNECT_DEMO",
    vnp_Locale: "vn",
    vnp_CurrCode: "VND",
    vnp_TxnRef: paymentCode,
    vnp_OrderInfo: String(orderInfo || `Ung ho V-CONNECT ${paymentCode}`)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d")
      .replace(/Đ/g, "D")
      .replace(/[^A-Za-z0-9\s-]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 180),
    vnp_OrderType: "other",
    vnp_Amount: Math.round(Number(amount) || 0) * 100,
    vnp_ReturnUrl: cfg.vnpReturnUrl,
    vnp_IpAddr: getClientIp(req),
    vnp_CreateDate: formatVietnamTimestamp(now),
    vnp_ExpireDate: formatVietnamTimestamp(expire)
  };

  if (bankCode) {
    vnpParams.vnp_BankCode = String(bankCode).trim().toUpperCase();
  }

  const secret = useExternal ? cfg.vnpHashSecret : getSandboxSecret();
  const { signData, secureHash } = signVnpayParams(vnpParams, secret);
  const baseUrl = useExternal ? cfg.vnpUrl : `${origin}/api/payments/sandbox/checkout`;

  return {
    provider: "vnpay",
    providerLabel: useExternal ? "VNPay Sandbox" : "Cổng VNPay Sandbox (Demo)",
    mode: useExternal ? "vnpay_sandbox" : "sandbox_local",
    checkoutUrl: `${baseUrl}?${signData}&vnp_SecureHash=${secureHash}`
  };
}

/**
 * Tạo link thanh toán PayOS API v2 (HMAC-SHA256)
 */
async function createPayosCheckout({ req, paymentCode, amount, description }) {
  const cfg = getGatewayStatus(req);
  if (!cfg.hasPayos) {
    throw new Error("Chưa cấu hình PayOS (PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY).");
  }

  const orderCode = Number(`${String(Date.now()).slice(-8)}${Math.floor(10 + Math.random() * 89)}`);
  const cleanAmount = Math.round(Number(amount) || 0);
  const cleanDesc = String(description || paymentCode)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^A-Za-z0-9\s]/g, "")
    .trim()
    .slice(0, 25);
  const returnUrl = `${cfg.payosReturnUrl}?code=${encodeURIComponent(paymentCode)}&orderCode=${orderCode}`;
  const cancelUrl = `${cfg.payosReturnUrl}?code=${encodeURIComponent(paymentCode)}&orderCode=${orderCode}&cancel=true`;

  const signStr = `amount=${cleanAmount}&cancelUrl=${cancelUrl}&description=${cleanDesc}&orderCode=${orderCode}&returnUrl=${returnUrl}`;
  const signature = crypto.createHmac("sha256", cfg.payosChecksumKey).update(signStr).digest("hex");

  const response = await fetch("https://api-merchant.payos.vn/v2/payment-requests", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-client-id": cfg.payosClientId,
      "x-api-key": cfg.payosApiKey
    },
    body: JSON.stringify({
      orderCode,
      amount: cleanAmount,
      description: cleanDesc,
      returnUrl,
      cancelUrl,
      signature
    })
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.code !== "00" || !payload.data?.checkoutUrl) {
    throw new Error(payload?.desc || "Không thể khởi tạo phiên thanh toán PayOS.");
  }

  return {
    provider: "payos",
    providerLabel: "PayOS (VietQR Tự động)",
    mode: "payos_live",
    orderCode: String(orderCode),
    checkoutUrl: payload.data.checkoutUrl
  };
}

function verifyPayosWebhookSignature(body, checksumKeyOverride = "") {
  const checksumKey = checksumKeyOverride || cleanEnv("PAYOS_CHECKSUM_KEY");
  const provided = String(body?.signature || "").trim().toLowerCase();
  const data = body?.data;
  if (!checksumKey || !provided || !data || typeof data !== "object") return false;

  const keys = Object.keys(data).sort();
  const signStr = keys
    .map((k) => {
      let val = data[k];
      if (val === null || val === undefined || val === "null" || val === "undefined") val = "";
      else if (Array.isArray(val) || typeof val === "object") val = JSON.stringify(val);
      return `${k}=${val}`;
    })
    .join("&");

  const expected = crypto.createHmac("sha256", checksumKey).update(signStr).digest("hex").toLowerCase();
  const bufA = Buffer.from(provided, "utf8");
  const bufB = Buffer.from(expected, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Tạo phiên thanh toán tự động theo cổng đang kích hoạt (PayOS → VNPay Sandbox → VNPay Sandbox tích hợp sẵn)
 */
async function createPaymentSession({ req, contribution, campaignTitle, preferredProvider = "" }) {
  const cfg = getGatewayStatus(req);
  const paymentCode = contribution.paymentCode;
  const amount = Number(contribution.amount) || 0;
  const orderInfo = `Ung ho ${paymentCode} ${String(campaignTitle || "V-CONNECT").slice(0, 80)}`;

  if ((preferredProvider === "payos" || cfg.activeProvider === "payos") && cfg.hasPayos) {
    try {
      return await createPayosCheckout({
        req,
        paymentCode,
        amount,
        description: paymentCode
      });
    } catch (err) {
      console.warn("[PayOS] Khởi tạo thất bại, chuyển sang VNPay:", err.message);
    }
  }

  return createVnpayCheckoutUrl({
    req,
    paymentCode,
    amount,
    orderInfo
  });
}

module.exports = {
  getAppOrigin,
  getGatewayStatus,
  signVnpayParams,
  verifyVnpayQuery,
  createVnpayCheckoutUrl,
  createPayosCheckout,
  verifyPayosWebhookSignature,
  createPaymentSession,
  getSandboxSecret
};
