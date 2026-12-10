module.exports = {
  notFound(req, res) {
    if (req.path.startsWith("/api/")) {
      return res.status(404).json({ error: "Không tìm thấy tài nguyên." });
    }
    res.status(404).type("text/plain").send("Không tìm thấy trang.");
  },

  handleError(error, req, res, next) {
    console.error(error);
    if (req.path.startsWith("/api/")) {
      if (error.name === "ValidationError" || error.name === "CastError") {
        return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
      }
      if (error.code === 11000) {
        return res.status(409).json({ error: "Dữ liệu đã tồn tại." });
      }
      const status = error.status || 500;
      return res.status(status).json({
        error: status < 500 ? error.message : "Đã xảy ra lỗi hệ thống."
      });
    }
    res.status(error.status || 500).type("text/plain").send("Đã xảy ra lỗi hệ thống.");
  }
};
