module.exports = {
  async create(req, res) {
    res.redirect(req.get("referer") || "/");
  }
};
