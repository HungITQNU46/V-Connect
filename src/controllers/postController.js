const pageResponse = require("../utils/pageResponse");

module.exports = {
  index(req, res) {
    return res.render("posts/index", { title: "Trang chủ V-CONNECT" });
  },

  detail(req, res) {
    return pageResponse.unavailable(req, res);
  },

  createPage(req, res) {
    return pageResponse.unavailable(req, res);
  },

  async create(req, res) {
    res.redirect("/posts");
  }
};
