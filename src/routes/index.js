const express = require("express");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const postRoutes = require("./postRoutes");
const commentRoutes = require("./commentRoutes");
const messageRoutes = require("./messageRoutes");
const postController = require("../controllers/postController");
const volunteerController = require("../controllers/volunteerController");

const router = express.Router();

router.get("/", postController.index);
router.get("/volunteer", volunteerController.dashboard);
router.get("/volunteer/attendance/:activityId/qr.png", volunteerController.attendanceQr);
router.get("/volunteer/donation/:campaignId/qr.png", volunteerController.donationQr);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/posts", postRoutes);
router.use("/comments", commentRoutes);
router.use("/messages", messageRoutes);

module.exports = router;
