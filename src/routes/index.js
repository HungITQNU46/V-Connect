const express = require("express");
const authRoutes = require("./authRoutes");
const postController = require("../controllers/postController");
const volunteerController = require("../controllers/volunteerController");
const authMiddleware = require("../middleware/authMiddleware");
const dashboardRoutes = require("./dashboardRoutes");
const volunteerApiRoutes = require("./volunteerApiRoutes");
const webhookController = require("../controllers/webhookController");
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

// Bank transfer auto-reconciliation Webhook (SePay / Casso)
router.post("/api/webhooks/sepay", webhookController.handleBankWebhook);
router.post("/api/webhooks/bank-transfer", webhookController.handleBankWebhook);

// Auth, Admin & Organizer routers (encoded)
router.use(paths.mount.auth, authRoutes);
router.use(paths.mount.admin, authMiddleware.requireRole("admin"), dashboardRoutes.admin);
router.use(paths.mount.organizer, authMiddleware.requireRole("organizer"), dashboardRoutes.organizer);

module.exports = router;
