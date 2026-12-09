const express = require("express");
const dashboardController = require("../controllers/dashboardController");
const organizerController = require("../controllers/organizerController");

const admin = express.Router();
const organizer = express.Router();

// Admin routes
admin.get("/", dashboardController.adminDashboard);
admin.get("/users", dashboardController.adminUsers);
admin.get("/organizations", dashboardController.adminOrganizations);
admin.get("/campaigns", dashboardController.adminUnavailable("Quản lý chiến dịch"));
admin.get("/reports", dashboardController.adminUnavailable("Báo cáo vi phạm"));
admin.get("/activity", dashboardController.adminUnavailable("Nhật ký hoạt động"));
admin.get("/notifications", dashboardController.adminNotifications);
admin.post("/notifications", dashboardController.adminCreateNotification);
admin.get("/analytics", dashboardController.adminAnalytics);

// Organizer dashboard
organizer.get("/", organizerController.dashboard);

// 1. Tổ chức & Điều phối hoạt động
organizer.get("/activities", organizerController.activitiesPage);
organizer.get("/activities/new", (req, res) => res.redirect("/organizer/activities?new=1"));
organizer.get("/activities/:id/edit", (req, res) => res.redirect(`/organizer/activities?edit=${encodeURIComponent(req.params.id)}`));
organizer.post("/activities", organizerController.createActivity);
organizer.post("/activities/:id/edit", organizerController.updateActivity);
organizer.post("/activities/:id/status", organizerController.updateActivityStatus);
organizer.post("/activities/:id/delete", organizerController.deleteActivity);
organizer.post("/activities/:id/notify", organizerController.notifyActivityVolunteers);

// 2. Xét duyệt & Phân công
organizer.get("/assignments", organizerController.assignmentsPage);
organizer.post("/assignments/add", organizerController.addAssignment);
organizer.post("/assignments/:id/decision", organizerController.decideRegistration);
organizer.post("/assignments/:id/assign", organizerController.assignTask);

// 3. Điểm danh & Nghiệm thu hoạt động
organizer.get("/attendance", organizerController.attendancePage);
organizer.get("/attendance/:activityId/qr.png", organizerController.attendanceQr);
organizer.post("/attendance/:activityId/regenerate-qr", organizerController.regenerateAttendanceQr);
organizer.post("/attendance/:registrationId/checkin", organizerController.manualCheckIn);
organizer.post("/attendance/:registrationId/complete", organizerController.completeAndCertify);
organizer.get("/attendance/:registrationId/certificate", organizerController.viewCertificate);
organizer.get("/attendance/:registrationId/certificate-qr.png", organizerController.certificateQr);

// 4. Quản lý chiến dịch Tiếp sức
organizer.get("/support", organizerController.supportPage);
organizer.get("/support/new", (req, res) => res.redirect("/organizer/support?new=1"));
organizer.post("/support", organizerController.createSupportCampaign);
organizer.post("/support/:id/edit", organizerController.updateSupportCampaign);
organizer.post("/support/:id/status", organizerController.updateSupportStatus);
organizer.post("/support/:id/delete", organizerController.deleteSupportCampaign);
organizer.post("/support/:id/contributions", organizerController.addContribution);
organizer.post("/support/contributions/:contributionId/confirm", organizerController.confirmContribution);
organizer.post("/support/:id/disbursements", organizerController.addDisbursement);
organizer.get("/support/:id/qr.png", organizerController.supportQr);

// 5. Tạo & gửi thông báo
organizer.get("/notifications", organizerController.notificationsPage);
organizer.post("/notifications", organizerController.createNotification);
organizer.post("/notifications/:id/delete", organizerController.deleteNotification);

// 6. Thống kê & Báo cáo
organizer.get("/reports", organizerController.reportsPage);
organizer.get("/reports/export/:type.csv", organizerController.exportReportCsv);
organizer.get("/reports/print", organizerController.printReportPage);

// 6. Cài đặt tổ chức & Bảo mật
organizer.get("/settings", dashboardController.organizerSettings);
organizer.post("/settings", dashboardController.updateOrganizerSettings);
organizer.get("/settings/password", (req, res) => res.redirect("/organizer/settings#doi-mat-khau"));
organizer.post("/settings/password", dashboardController.updateOrganizerPassword);

// Backward-compatible redirects for previous organizer paths
organizer.get(["/campaigns", "/campaigns/new", "/campaigns/:id/edit"], (req, res) => res.redirect("/organizer/activities"));
organizer.get(["/registrations", "/volunteers"], (req, res) => res.redirect("/organizer/assignments"));
organizer.get(["/donations/money", "/donations/items", "/resources", "/finance"], (req, res) => res.redirect("/organizer/support"));

module.exports = { admin, organizer };
