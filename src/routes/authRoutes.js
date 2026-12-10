const express = require("express");
const authController = require("../controllers/authController");
const paths = require("../utils/routePaths");

const router = express.Router();

router.get(`/${paths.seg.auth.login}`, authController.loginPage);
router.post(`/${paths.seg.auth.login}`, authController.login);
router.get(`/${paths.seg.auth.register}`, authController.registerPage);
router.post(`/${paths.seg.auth.register}`, authController.register);
router.get(`/${paths.seg.auth.forgotPassword}`, authController.forgotPasswordPage);
router.post(`/${paths.seg.auth.forgotPassword}`, authController.forgotPassword);
router.post(`/${paths.seg.auth.verifyOtp}`, authController.verifyResetOtp);
router.get(`/${paths.seg.auth.resetPassword}`, authController.resetPasswordPage);
router.post(`/${paths.seg.auth.resetPassword}`, authController.resetPassword);
router.post(`/${paths.seg.auth.logout}`, authController.logout);
router.get(`/${paths.seg.auth.logout}`, authController.logout);

module.exports = router;
