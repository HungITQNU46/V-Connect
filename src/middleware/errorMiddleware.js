module.exports = {
  notFound(req, res) {
    const wantsJson =
      req.path.startsWith("/api/") ||
      (req.headers.accept && req.headers.accept.includes("application/json"));
    if (wantsJson) {
      return res.status(404).json({ error: "Không tìm thấy tài nguyên." });
    }
    res.status(404).type("text/plain").send("Không tìm thấy trang.");
  },

  handleError(error, req, res, next) {
    console.error(error);
    const wantsJson =
      req.path.startsWith("/api/") ||
      (req.headers.accept && req.headers.accept.includes("application/json"));

    if (wantsJson) {
      if (error.type === "entity.too.large" || error.status === 413) {
        return res.status(413).json({
          error: "Tổng dung lượng tệp tải lên quá lớn. Vui lòng chọn ảnh/tệp nhẹ hơn (tối đa 5MB mỗi tệp)."
        });
      }
      if (error.name === "ValidationError" || error.name === "CastError") {
        return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
      }
      if (error.code === 11000) {
        return res.status(409).json({ error: "Dữ liệu đã tồn tại." });
      }
      if (String(error.message || "").includes("BSON") || String(error.message || "").includes("16777216")) {
        return res.status(413).json({
          error: "Tổng dung lượng các tệp minh chứng vượt giới hạn lưu trữ (tối đa ~12MB cho toàn bộ hồ sơ). Vui lòng giảm dung lượng ảnh hoặc PDF."
        });
      }
      const status = error.status || 500;
      return res.status(status).json({
        error: status < 500 ? error.message : "Đã xảy ra lỗi hệ thống."
      });
    }
    res.status(error.status || 500).type("text/plain").send("Đã xảy ra lỗi hệ thống.");
  }
};
