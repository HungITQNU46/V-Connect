const crypto = require("crypto");

// Chu kỳ xoay vòng mã QR động chuẩn TOTP (30 giây / lần)
const QR_TOTP_STEP_SECONDS = 30;
// Cho phép trễ 1 chu kỳ liền trước (grace window) để TNV kịp bấm nút sau khi quét ở giây thứ 28-29
const QR_TOTP_ALLOWED_PAST_BUCKETS = 1;

function getCurrentBucket(nowMs = Date.now(), stepSeconds = QR_TOTP_STEP_SECONDS) {
  return Math.floor(nowMs / (stepSeconds * 1000));
}

function getSecondsRemaining(nowMs = Date.now(), stepSeconds = QR_TOTP_STEP_SECONDS) {
  const stepMs = stepSeconds * 1000;
  const elapsedMs = nowMs % stepMs;
  return Math.max(1, Math.ceil((stepMs - elapsedMs) / 1000));
}

function deriveQrTotpToken(secret, activityId, bucket) {
  const cleanSecret = String(secret || "").trim();
  const cleanActId = String(activityId || "").trim();
  if (!cleanSecret || !cleanActId) return "";
  return crypto
    .createHmac("sha256", cleanSecret)
    .update(`vconnect-qr-totp:${cleanActId}:${bucket}`)
    .digest("hex")
    .slice(0, 20);
}

function generateCurrentQrTotp(secret, activityId, nowMs = Date.now()) {
  const bucket = getCurrentBucket(nowMs);
  return {
    token: deriveQrTotpToken(secret, activityId, bucket),
    bucket,
    stepSeconds: QR_TOTP_STEP_SECONDS,
    secondsRemaining: getSecondsRemaining(nowMs)
  };
}

function safeHexEqual(a, b) {
  const bufA = Buffer.from(String(a || "").trim().toLowerCase(), "utf8");
  const bufB = Buffer.from(String(b || "").trim().toLowerCase(), "utf8");
  if (!bufA.length || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Xác thực mã QR động TOTP:
 * - Hợp lệ nếu khớp bucket hiện tại hoặc bucket liền trước (tổng thời gian sống 30–60 giây).
 * - Ảnh chụp màn hình gửi cho người ở xa sẽ tự động hết hạn ngay sau chu kỳ xoay vòng.
 */
function verifyQrTotpToken(secret, activityId, providedToken, nowMs = Date.now()) {
  const cleanProvided = String(providedToken || "").trim().toLowerCase();
  if (!cleanProvided || !secret || !activityId) return { valid: false, reason: "INVALID" };

  const currentBucket = getCurrentBucket(nowMs);
  for (let offset = 0; offset <= QR_TOTP_ALLOWED_PAST_BUCKETS; offset += 1) {
    const expected = deriveQrTotpToken(secret, activityId, currentBucket - offset);
    if (safeHexEqual(expected, cleanProvided)) {
      return { valid: true, bucketOffset: offset };
    }
  }

  // Kiểm tra xem có phải là mã TOTP cũ đã hết hạn (trong vòng 20 phút gần nhất) để trả thông báo rõ ràng
  for (let offset = QR_TOTP_ALLOWED_PAST_BUCKETS + 1; offset <= 40; offset += 1) {
    const oldExpected = deriveQrTotpToken(secret, activityId, currentBucket - offset);
    if (safeHexEqual(oldExpected, cleanProvided)) {
      return { valid: false, reason: "EXPIRED" };
    }
  }

  return { valid: false, reason: "INVALID" };
}

module.exports = {
  QR_TOTP_STEP_SECONDS,
  getCurrentBucket,
  getSecondsRemaining,
  deriveQrTotpToken,
  generateCurrentQrTotp,
  verifyQrTotpToken
};
