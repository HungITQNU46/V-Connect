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
const volunteerApiRoutes = require("./volunteerApiRoutes");
const organizerApiRoutes = require("./organizerApiRoutes");

const router = express.Router();

router.use(authMiddleware.attachUser);
router.get("/", postController.index);
router.get("/volunteer", authMiddleware.requireRole("volunteer"), volunteerController.dashboard);
router.get("/volunteer/attendance/:activityId/qr.png", volunteerController.attendanceQr);
router.get("/volunteer/donation/:campaignId/qr.png", volunteerController.donationQr);
router.use("/auth", authRoutes);
router.use("/api/volunteer", volunteerApiRoutes);
router.use("/api/organizer", organizerApiRoutes);
router.use("/admin", authMiddleware.requireRole("admin"), dashboardRoutes.admin);
router.use("/organizer", authMiddleware.requireRole("organizer"), dashboardRoutes.organizer);
router.use("/users", userRoutes);
router.use("/posts", postRoutes);
router.use("/comments", commentRoutes);
router.use("/messages", messageRoutes);

module.exports = router;
