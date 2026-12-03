const pageResponse = require("../utils/pageResponse");

module.exports = {
  loginPage(req, res) {
    return res.render("auth/login");
  },

  login(req, res) {
    res.redirect("/");
  },

  registerPage(req, res) {
    return res.render("auth/register");
  },

  register(req, res) {
    res.redirect("/auth/login");
  }
};
