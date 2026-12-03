const express = require("express");
const userController = require("../controllers/userController");

const router = express.Router();

router.get("/:id", userController.profile);
router.get("/:id/edit", userController.editProfile);
router.put("/:id", userController.updateProfile);
router.post("/:id", userController.updateProfile);

module.exports = router;
