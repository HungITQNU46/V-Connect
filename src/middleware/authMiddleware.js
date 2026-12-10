const User = require("../models/User");
const jwt = require("../utils/jwt");

function readCookie(req, name) {
  const cookieHeader = req.headers.cookie || "";
  const value = cookieHeader.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`));
  return value ? decodeURIComponent(value.slice(name.length + 1)) : null;
}

function attachUser(req, res, next) {
  const token = readCookie(req, "vconnect_session");
  if (!token) return next();

  let session;
  try {
    session = jwt.verify(token);
  } catch (error) {
    return next(error);
  }
  if (!session) return next();

  User.findById(session.userId)
    .select("name email role organizationName phone avatar volunteerProfile")
    .then((user) => {
      if (user) req.user = user;
      next();
    })
    .catch(next);
}

function requireAuth(req, res, next) {
  if (!req.user) return res.redirect("/auth/login");
  next();
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.redirect("/auth/login");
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
