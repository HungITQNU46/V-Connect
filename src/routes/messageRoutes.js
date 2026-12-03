const express = require("express");
const messageController = require("../controllers/messageController");

const router = express.Router();

router.get("/", messageController.index);
router.post("/", messageController.send);

module.exports = router;
