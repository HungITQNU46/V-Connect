const express = require("express");
const controller = require("../controllers/organizerApiController");
const asyncRoute = require("../utils/asyncRoute");
const { requireApiAuth, requireApiRole } = require("../middleware/apiAuthMiddleware");

const router = express.Router();

router.use(requireApiAuth, requireApiRole("organizer"));
router.get("/activities", asyncRoute(controller.listActivities));
router.post("/activities", asyncRoute(controller.createActivity));
router.patch("/activities/:activityId", asyncRoute(controller.updateActivity));
router.get("/activities/:activityId/applications", asyncRoute(controller.listApplications));
router.patch(
  "/activities/:activityId/applications/:applicationId/review",
  asyncRoute(controller.reviewApplication)
);
router.put(
  "/activities/:activityId/applications/:applicationId/assignments",
  asyncRoute(controller.assignTasks)
);
router.post(
  "/activities/:activityId/applications/:applicationId/complete",
  asyncRoute(controller.completeApplication)
);
router.get("/campaigns", asyncRoute(controller.listCampaigns));
router.post("/campaigns", asyncRoute(controller.createCampaign));
router.patch("/campaigns/:campaignId", asyncRoute(controller.updateCampaign));
router.post("/campaigns/:campaignId/transparency", asyncRoute(controller.addTransparencyEntry));
router.get("/campaigns/:campaignId/donations", asyncRoute(controller.listCampaignDonations));
router.patch(
  "/campaigns/:campaignId/donations/:donationId/review",
  asyncRoute(controller.reviewDonation)
);

module.exports = router;
