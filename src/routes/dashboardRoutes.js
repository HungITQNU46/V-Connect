const express = require("express");
const dashboardController = require("../controllers/dashboardController");

const admin = express.Router();
const organizer = express.Router();

admin.get("/", dashboardController.adminDashboard);
admin.get("/users", dashboardController.adminUsers);
admin.get("/organizations", dashboardController.adminOrganizations);
admin.get("/campaigns", dashboardController.adminUnavailable("Quản lý chiến dịch"));
admin.get("/reports", dashboardController.adminUnavailable("Báo cáo vi phạm"));
admin.get("/activity", dashboardController.adminUnavailable("Nhật ký hoạt động"));
admin.get("/notifications", dashboardController.adminNotifications);
admin.get("/analytics", dashboardController.adminAnalytics);

const organizerModules = {
  activities: {
    title: "Tổ chức & Điều phối hoạt động",
    subtitle: "Quản lý hoạt động, đầu việc, chỉ tiêu nhân sự, kỹ năng và thông báo tới tình nguyện viên.",
    features: [
      "Tạo, chỉnh sửa và đóng hoạt động; quản lý thời gian, địa điểm, số lượng cần tuyển.",
      "Chia đầu việc cụ thể, quy định số người cần và kỹ năng bắt buộc/ưu tiên.",
      "Gửi thông báo nhắc lịch hoặc cập nhật thay đổi tới tình nguyện viên."
    ]
  },
  assignments: {
    title: "Xét duyệt & Phân công",
    subtitle: "Duyệt hồ sơ đăng ký, nhận gợi ý ứng viên phù hợp và điều phối phân công.",
    features: [
      "Theo dõi danh sách đăng ký, duyệt hoặc từ chối ứng viên.",
      "Gợi ý ứng viên phù hợp dựa trên kỹ năng và lịch rảnh.",
      "Xác nhận, điều chỉnh phân công và cảnh báo đầu việc thiếu người."
    ]
  },
  attendance: {
    title: "Điểm danh & Nghiệm thu hoạt động",
    subtitle: "Điểm danh bằng mã QR, chốt giờ tình nguyện, đánh giá và cấp chứng nhận điện tử.",
    features: [
      "Tạo mã QR điểm danh theo hoạt động/ca làm việc; hỗ trợ điểm danh thủ công và chỉnh giờ ngoại lệ.",
      "Xác nhận hoàn thành nhiệm vụ, chốt giờ tình nguyện và đánh giá thái độ/kỹ năng.",
      "Cấp e-Certificate kèm mã QR xác thực và trao huy hiệu thành tích."
    ]
  },
  support: {
    title: "Quản lý chiến dịch Tiếp sức",
    subtitle: "Tạo và điều phối chiến dịch kêu gọi tài chính, hiện vật và cập nhật sao kê minh bạch.",
    features: [
      "Tạo, chỉnh sửa, kết thúc chiến dịch ủng hộ tiền/hiện vật kèm mục tiêu, thời hạn và phương thức tiếp nhận.",
      "Theo dõi danh sách đóng góp, tiến độ gây quỹ và xác nhận tiếp nhận hiện vật.",
      "Cập nhật tiến độ giải ngân, hình ảnh thực tế và sao kê minh bạch sau chiến dịch."
    ]
  },
  reports: {
    title: "Thống kê & Báo cáo",
    subtitle: "Tổng hợp số liệu hoạt động, giờ tình nguyện, nguồn lực huy động và xuất báo cáo.",
    features: [
      "Thống kê tổng hoạt động, lượt tham gia, giờ tình nguyện đã xác minh và nguồn lực tiếp sức.",
      "Xuất danh sách phân công, bảng điểm danh, danh sách ủng hộ và báo cáo tổng kết (Excel/PDF)."
    ]
  }
};

organizer.get("/", dashboardController.organizerDashboard);
organizer.get("/activities", dashboardController.organizerUnavailable(organizerModules.activities.title, organizerModules.activities));
organizer.get("/activities/new", dashboardController.organizerUnavailable(organizerModules.activities.title, organizerModules.activities));
organizer.get("/activities/:id/edit", dashboardController.organizerUnavailable(organizerModules.activities.title, organizerModules.activities));
organizer.get("/assignments", dashboardController.organizerUnavailable(organizerModules.assignments.title, organizerModules.assignments));
organizer.get("/attendance", dashboardController.organizerUnavailable(organizerModules.attendance.title, organizerModules.attendance));
organizer.get("/support", dashboardController.organizerUnavailable(organizerModules.support.title, organizerModules.support));
organizer.get("/reports", dashboardController.organizerUnavailable(organizerModules.reports.title, organizerModules.reports));
organizer.get("/settings", dashboardController.organizerSettings);
organizer.post("/settings", dashboardController.updateOrganizerSettings);
organizer.post("/settings/password", dashboardController.updateOrganizerPassword);

// Backward-compatible redirects for previous organizer paths
organizer.get(["/campaigns", "/campaigns/new", "/campaigns/:id/edit"], (req, res) => res.redirect("/organizer/activities"));
organizer.get(["/registrations", "/volunteers"], (req, res) => res.redirect("/organizer/assignments"));
organizer.get(["/donations/money", "/donations/items", "/resources", "/finance"], (req, res) => res.redirect("/organizer/support"));

module.exports = { admin, organizer };
