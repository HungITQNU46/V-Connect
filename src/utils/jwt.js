const crypto = require("crypto");
const { sessionSecret } = require("../config/app");

const SESSION_DURATION_SECONDS = 8 * 60 * 60;
const COOKIE_NAME = "vconnect_session";
const ROLE_COOKIE_NAMES = {
  volunteer: "vconnect_session_volunteer",
  organizer: "vconnect_session_organizer",
  admin: "vconnect_session_admin"
};

function getCookieNameForRole(role) {
  return ROLE_COOKIE_NAMES[String(role || "").toLowerCase()] || COOKIE_NAME;
}

function cookieAttr(maxAge) {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function setSessionCookie(res, token, role) {
  const encoded = encodeURIComponent(token);
  const attr = cookieAttr(SESSION_DURATION_SECONDS);
  const roleCookie = ROLE_COOKIE_NAMES[String(role || "").toLowerCase()];
  const headers = roleCookie
    ? [`${roleCookie}=${encoded}; ${attr}`, `${COOKIE_NAME}=${encoded}; ${attr}`]
    : [`${COOKIE_NAME}=${encoded}; ${attr}`];
  res.setHeader("Set-Cookie", headers);
}

function clearSessionCookie(res, role) {
  const attr = cookieAttr(0);
  const roleCookie = ROLE_COOKIE_NAMES[String(role || "").toLowerCase()];
  const headers = roleCookie
    ? [`${roleCookie}=; ${attr}`, `${COOKIE_NAME}=; ${attr}`]
    : [
        `${COOKIE_NAME}=; ${attr}`,
        ...Object.values(ROLE_COOKIE_NAMES).map((name) => `${name}=; ${attr}`)
      ];
  res.setHeader("Set-Cookie", headers);
}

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
  const iat = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({ sub: String(userId), iat, exp: iat + SESSION_DURATION_SECONDS })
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
    return { userId: data.sub, iat: Number.isInteger(data.iat) ? data.iat : 0 };
  } catch {
    return null;
  }
}

module.exports = {
  sign,
  verify,
  SESSION_DURATION_SECONDS,
  COOKIE_NAME,
  ROLE_COOKIE_NAMES,
  getCookieNameForRole,
  setSessionCookie,
  clearSessionCookie
};
