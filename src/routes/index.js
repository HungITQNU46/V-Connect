const express = require("express");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const postRoutes = require("./postRoutes");
const commentRoutes = require("./commentRoutes");
const messageRoutes = require("./messageRoutes");
const postController = require("../controllers/postController");
const volunteerController = require("../controllers/volunteerController");
const authMiddleware = require("../middleware/authMiddleware");
const dashboardRoutes = require("./dashboardRoutes");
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

// Volunteer routes (encoded)
router.get(paths.volunteer.home, authMiddleware.requireRole("volunteer"), volunteerController.dashboard);
router.get(`${paths.volunteer.attendanceQrBase}/:activityId`, volunteerController.attendanceQr);
router.get(`${paths.volunteer.donationQrBase}/:campaignId`, volunteerController.donationQr);

// Auth, Admin & Organizer routers (encoded)
router.use(paths.mount.auth, authRoutes);
router.use(paths.mount.admin, authMiddleware.requireRole("admin"), dashboardRoutes.admin);
router.use(paths.mount.organizer, authMiddleware.requireRole("organizer"), dashboardRoutes.organizer);

// Remaining stub routers
router.use("/users", userRoutes);
router.use("/posts", postRoutes);
router.use("/comments", commentRoutes);
router.use("/messages", messageRoutes);

module.exports = router;
