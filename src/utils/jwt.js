const crypto = require("crypto");
const { sessionSecret } = require("../config/app");

const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function getSecret() {
  if (!sessionSecret || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET phải được cấu hình với ít nhất 32 ký tự.");
  }
  return sessionSecret;
}

function signature(payload) {
  return crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function sign(userId) {
  const payload = Buffer.from(
    JSON.stringify({ sub: String(userId), exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS })
  ).toString("base64url");
  return `${payload}.${signature(payload)}`;
}

function verify(token) {
  if (typeof token !== "string") return null;
  const [payload, providedSignature, extra] = token.split(".");
  if (!payload || !providedSignature || extra) return null;

  const expectedSignature = Buffer.from(signature(payload));
  const actualSignature = Buffer.from(providedSignature);
  if (
    expectedSignature.length !== actualSignature.length ||
    !crypto.timingSafeEqual(expectedSignature, actualSignature)
  ) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data.sub || !Number.isInteger(data.exp) || data.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    return { userId: data.sub };
  } catch {
    return null;
  }
}

module.exports = { sign, verify, SESSION_DURATION_SECONDS };
