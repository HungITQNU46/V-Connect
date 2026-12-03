const express = require("express");
const authRoutes = require("./authRoutes");
const userRoutes = require("./userRoutes");
const postRoutes = require("./postRoutes");
const commentRoutes = require("./commentRoutes");
const messageRoutes = require("./messageRoutes");
const postController = require("../controllers/postController");

const router = express.Router();

router.get("/", postController.index);
router.use("/auth", authRoutes);
router.use("/users", userRoutes);
router.use("/posts", postRoutes);
router.use("/comments", commentRoutes);
router.use("/messages", messageRoutes);

module.exports = router;
