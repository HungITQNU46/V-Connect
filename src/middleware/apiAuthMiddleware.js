function requireApiAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: "Vui lòng đăng nhập để tiếp tục." });
  }
  next();
}

function requireApiRole(role) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Vui lòng đăng nhập để tiếp tục." });
    }
    if (req.user.role !== role) {
      return res.status(403).json({ error: "Bạn không có quyền thực hiện thao tác này." });
    }
    next();
  };
}

module.exports = { requireApiAuth, requireApiRole };
