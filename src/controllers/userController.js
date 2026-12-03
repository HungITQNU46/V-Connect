const pageResponse = require("../utils/pageResponse");

module.exports = {
  profile(req, res) {
    return pageResponse.unavailable(req, res);
  },

  editProfile(req, res) {
    return pageResponse.unavailable(req, res);
  },

  updateProfile(req, res) {
    res.redirect(`/users/${req.params.id}`);
  }
};
