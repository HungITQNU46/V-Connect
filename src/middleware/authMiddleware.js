const User = require("../models/User");
const jwt = require("../utils/jwt");
const paths = require("../utils/routePaths");

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || "";
  const value = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

function resolveTargetRole(req) {
  const p = String(req.path || "");
  if (p.startsWith(paths.mount.admin)) return "admin";
  if (p.startsWith(paths.mount.organizer)) return "organizer";
  if (
    p.startsWith(paths.mount.volunteer) ||
    p.startsWith("/api/volunteer") ||
    p === paths.publicApi.qrAttendance
  ) {
    return "volunteer";
  }
  return null;
}

function resolveSessionToken(req) {
  const targetRole = resolveTargetRole(req);
  if (targetRole) {
    const roleToken = readCookie(req, jwt.getCookieNameForRole(targetRole));
    if (roleToken) return roleToken;
    return readCookie(req, jwt.COOKIE_NAME);
  }

  const defaultToken = readCookie(req, jwt.COOKIE_NAME);
  if (defaultToken) return defaultToken;

  for (const name of Object.values(jwt.ROLE_COOKIE_NAMES)) {
    const t = readCookie(req, name);
    if (t) return t;
  }
  return null;
}

function attachUser(req, res, next) {
  const token = resolveSessionToken(req);
  if (!token) return next();

  let session;
  try {
    session = jwt.verify(token);
  } catch (error) {
    return next(error);
  }
  if (!session) return next();

  User.findById(session.userId)
    .select("name email role organizationName phone avatar passwordChangedAt isActive lockReason organizationStatus organizationType kycRejectionReason kycSubmittedAt isOnline lastActiveAt volunteerProfile")
    .then((user) => {
      if (user && user.isActive !== false) {
        const changedAtSec = user.passwordChangedAt
          ? Math.floor(new Date(user.passwordChangedAt).getTime() / 1000)
          : 0;
        if (!changedAtSec || session.iat >= changedAtSec) {
          req.user = user;
          const now = Date.now();
          const lastMs = user.lastActiveAt ? new Date(user.lastActiveAt).getTime() : 0;
          if (!user.isOnline || now - lastMs > 60 * 1000) {
            User.updateOne(
              { _id: user._id },
              { $set: { isOnline: true, lastActiveAt: new Date(now) } }
            ).catch(() => {});
          }
        }
      }
      next();
    })
    .catch(next);
}

function requireAuth(req, res, next) {
  if (!req.user) return res.redirect(paths.auth.login);
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.redirect(paths.auth.login);
    if (req.user.role !== role) {
      return res.status(403).render("dashboard/forbidden", {
        title: "Không có quyền truy cập",
        role: req.user.role
      });
    }
    next();
  };
}

module.exports = { attachUser, requireAuth, requireRole };
