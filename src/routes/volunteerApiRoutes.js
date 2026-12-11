const express = require("express");
const controller = require("../controllers/volunteerApiController");
const asyncRoute = require("../utils/asyncRoute");
const { requireApiAuth, requireApiRole } = require("../middleware/apiAuthMiddleware");

const router = express.Router();

router.use(requireApiAuth, requireApiRole("volunteer"));

// Hồ sơ & Bảo mật
router.get("/profile", asyncRoute(controller.getProfile));
router.patch("/profile", asyncRoute(controller.updateProfile));
router.post("/profile/avatar", asyncRoute(controller.updateAvatar));
router.post("/password", asyncRoute(controller.changePassword));

// Hoạt động, Đăng ký & Điểm danh QR
router.get("/activities", asyncRoute(controller.listActivities));
router.get("/activities/:activityId", asyncRoute(controller.getActivity));
router.post("/activities/:activityId/registrations", asyncRoute(controller.registerForActivity));
router.delete("/activities/:activityId/registrations", asyncRoute(controller.cancelRegistration));
router.post("/activities/:activityId/checkin", asyncRoute(controller.checkInActivity));
router.post("/attendance/scan", asyncRoute(controller.scanAttendanceQr));
router.get("/registrations", asyncRoute(controller.listRegistrations));

// Chiến dịch Tiếp sức & Đóng góp
router.get("/campaigns", asyncRoute(controller.listCampaigns));
router.get("/campaigns/:campaignId", asyncRoute(controller.getCampaign));
router.post("/campaigns/:campaignId/donations", asyncRoute(controller.createDonation));
router.get("/donations", asyncRoute(controller.listDonations));
router.get("/donations/:donationId/status", asyncRoute(controller.getDonationStatus));
router.post("/donations/:donationId/proof", asyncRoute(controller.attachDonationProof));
router.get("/donations/:donationId/receipt", asyncRoute(controller.getReceipt));
router.get("/donations/:donationId/receipt/download", asyncRoute(controller.downloadReceipt));

// Hành trình & Chứng nhận điện tử
router.get("/journey", asyncRoute(controller.getJourney));
router.get("/certificates", asyncRoute(controller.listCertificates));
router.get("/certificates/:certificateId/qr.png", asyncRoute(controller.certificateQr));
router.get("/certificates/:certificateId/download", asyncRoute(controller.downloadCertificate));

// Thông báo từ Ban tổ chức & Hệ thống
router.get("/notifications", asyncRoute(controller.listNotifications));
router.patch("/notifications/:notificationId/read", asyncRoute(controller.markNotificationRead));
router.post("/notifications/read-all", asyncRoute(controller.markAllNotificationsRead));

module.exports = router;
