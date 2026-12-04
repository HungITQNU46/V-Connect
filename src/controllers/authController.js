const pageResponse = require("../utils/pageResponse");

module.exports = {
  loginPage(req, res) {
    return res.render("auth/login");
  },

  login(req, res) {
    const role = (req.body && req.body.role) || req.query.role;
    res.redirect(role === "volunteer" ? "/volunteer" : "/");
  },

  registerPage(req, res) {
    return res.render("auth/register");
  },

  register(req, res) {
    const role = req.body && req.body.role;
    res.redirect(role === "volunteer" ? "/volunteer" : "/");
  },

  logout(req, res) {
    res.redirect("/");
  }
};
