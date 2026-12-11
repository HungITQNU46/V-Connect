const express = require("express");
const authRoutes = require("./authRoutes");
const postController = require("../controllers/postController");
const volunteerController = require("../controllers/volunteerController");
const authMiddleware = require("../middleware/authMiddleware");
const dashboardRoutes = require("./dashboardRoutes");
const volunteerApiRoutes = require("./volunteerApiRoutes");
const webhookController = require("../controllers/webhookController");
const paymentController = require("../controllers/paymentController");
const paths = require("../utils/routePaths");

const router = express.Router();

router.use((req, res, next) => {
  res.locals.paths = paths;
  next();
});

router.use(authMiddleware.attachUser);
router.get("/", postController.index);

// Public interactive APIs (encoded)
router.post(`${paths.publicApi.registerActivityBase}/:id`, postController.publicRegisterActivity);
router.post(`${paths.publicApi.contributeSupportBase}/:id`, postController.publicContributeSupport);
router.get(`${paths.publicApi.supportQrBase}/:id`, postController.publicSupportQr);
router.get(paths.publicApi.qrAttendance, volunteerController.qrCheckInPage);
router.post(paths.publicApi.qrAttendance, volunteerController.qrCheckInSubmit);

// Volunteer routes (encoded)
router.get(paths.volunteer.home, authMiddleware.requireRole("volunteer"), volunteerController.dashboard);
router.get(`${paths.volunteer.attendanceQrBase}/:activityId`, volunteerController.attendanceQr);
router.get(`${paths.volunteer.donationQrBase}/:campaignId`, volunteerController.donationQr);

// Volunteer JSON API
router.use("/api/volunteer", volunteerApiRoutes);

// Online Payment Gateways (VNPay Sandbox 2.1.0 & PayOS API v2 — Auto-confirm 100%)
router.get("/api/payments/sandbox/checkout", paymentController.sandboxCheckoutPage);
router.post("/api/payments/sandbox/confirm", paymentController.sandboxCheckoutConfirm);
router.get("/api/payments/vnpay/return", paymentController.vnpayReturn);
router.get("/api/payments/vnpay/ipn", paymentController.vnpayIpn);
router.get("/api/payments/payos/return", paymentController.payosReturn);
router.post("/api/payments/payos/webhook", paymentController.payosWebhook);

// Bank transfer auto-reconciliation Webhook (SePay / Casso — per-organizer & global fallback)
router.post("/api/webhooks/sepay/:organizerId", webhookController.handleBankWebhook);
router.post("/api/webhooks/sepay", webhookController.handleBankWebhook);
router.post("/api/webhooks/bank-transfer", webhookController.handleBankWebhook);

// Auth, Admin & Organizer routers (encoded)
router.use(paths.mount.auth, authRoutes);
router.use(paths.mount.admin, authMiddleware.requireRole("admin"), dashboardRoutes.admin);
router.use(paths.mount.organizer, authMiddleware.requireRole("organizer"), dashboardRoutes.organizer);

module.exports = router;
