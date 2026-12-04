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

organizer.get("/", dashboardController.organizerDashboard);
organizer.get("/campaigns", dashboardController.organizerUnavailable("Quản lý chiến dịch"));
organizer.get("/campaigns/new", dashboardController.organizerUnavailable("Tạo chiến dịch"));
organizer.get("/campaigns/:id/edit", dashboardController.organizerUnavailable("Chỉnh sửa chiến dịch"));
organizer.get("/registrations", dashboardController.organizerUnavailable("Đăng ký tình nguyện viên"));
organizer.get("/volunteers", dashboardController.organizerUnavailable("Tình nguyện viên & phân công"));
organizer.get("/attendance", dashboardController.organizerUnavailable("Điểm danh tình nguyện viên"));
organizer.get("/donations/money", dashboardController.organizerUnavailable("Quyên góp tiền"));
organizer.get("/donations/items", dashboardController.organizerUnavailable("Quyên góp hiện vật & kho"));
organizer.get("/resources", dashboardController.organizerUnavailable("Phân bổ nguồn lực"));
organizer.get("/finance", dashboardController.organizerUnavailable("Quản lý thu chi"));
organizer.get("/reports", dashboardController.organizerUnavailable("Báo cáo minh bạch"));
organizer.get("/settings", dashboardController.organizerSettings);
organizer.post("/settings", dashboardController.updateOrganizerSettings);

module.exports = { admin, organizer };
