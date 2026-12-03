module.exports = {
  notFound(req, res) {
    res.status(404).type("text/plain").send("Không tìm thấy trang.");
  },

  handleError(error, req, res, next) {
    console.error(error);
    res.status(error.status || 500).type("text/plain").send("Đã xảy ra lỗi hệ thống.");
  }
};
