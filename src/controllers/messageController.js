const pageResponse = require("../utils/pageResponse");

module.exports = {
  index(req, res) {
    return pageResponse.unavailable(req, res);
  },

  send(req, res) {
    res.redirect("/messages");
  }
};
