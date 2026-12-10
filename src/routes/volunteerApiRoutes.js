const express = require("express");
const controller = require("../controllers/volunteerApiController");
const asyncRoute = require("../utils/asyncRoute");
const { requireApiAuth, requireApiRole } = require("../middleware/apiAuthMiddleware");

const router = express.Router();

router.use(requireApiAuth, requireApiRole("volunteer"));
router.get("/profile", asyncRoute(controller.getProfile));
router.patch("/profile", asyncRoute(controller.updateProfile));
router.post("/profile/avatar", asyncRoute(controller.updateAvatar));
router.get("/activities", asyncRoute(controller.listActivities));
router.get("/activities/:activityId", asyncRoute(controller.getActivity));
router.post("/activities/:activityId/registrations", asyncRoute(controller.registerForActivity));
router.delete("/activities/:activityId/registrations", asyncRoute(controller.cancelRegistration));
router.get("/registrations", asyncRoute(controller.listRegistrations));
router.get("/campaigns", asyncRoute(controller.listCampaigns));
router.get("/campaigns/:campaignId", asyncRoute(controller.getCampaign));
router.post("/campaigns/:campaignId/donations", asyncRoute(controller.createDonation));
router.get("/donations", asyncRoute(controller.listDonations));
router.get("/donations/:donationId/receipt", asyncRoute(controller.getReceipt));
router.get("/donations/:donationId/receipt/download", asyncRoute(controller.downloadReceipt));
router.get("/journey", asyncRoute(controller.getJourney));
router.get("/certificates", asyncRoute(controller.listCertificates));
router.get("/certificates/:certificateId/download", asyncRoute(controller.downloadCertificate));

module.exports = router;
