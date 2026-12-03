const express = require("express");
const postController = require("../controllers/postController");

const router = express.Router();

router.get("/", postController.index);
router.get("/create", postController.createPage);
router.post("/", postController.create);
router.get("/:id", postController.detail);

module.exports = router;
