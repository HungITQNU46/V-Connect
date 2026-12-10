const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const ActivityApplication = require("../src/models/ActivityApplication");
const Campaign = require("../src/models/Campaign");
const Certificate = require("../src/models/Certificate");
const Donation = require("../src/models/Donation");
const VolunteerActivity = require("../src/models/VolunteerActivity");

const id = () => new mongoose.Types.ObjectId();

test("activity schema rejects fractional capacity and invalid dates", async () => {
  const activity = new VolunteerActivity({
    title: "Hoạt động",
    description: "Mô tả",
    organizer: id(),
    location: "Quy Nhơn",
    category: "Môi trường",
    registrationOpensAt: new Date("2026-12-09T08:00:00Z"),
    startsAt: new Date("2026-12-10T09:00:00Z"),
    endsAt: new Date("2026-12-10T08:00:00Z"),
    registrationClosesAt: new Date("2026-12-10T08:00:00Z"),
    capacity: 1.5
  });
  await assert.rejects(activity.validate(), (error) => {
    assert.ok(error.errors.capacity);
    assert.ok(error.errors.endsAt);
    return true;
  });
});

test("campaign, donation, application, and certificate schemas enforce enumerated states", async () => {
  const campaign = new Campaign({
    title: "Chiến dịch",
    description: "Mô tả",
    organizer: id(),
    targetAmount: 100000,
    status: "paid"
  });
  const donation = new Donation({
    campaign: id(),
    donor: id(),
    donorName: "Tình nguyện viên",
    kind: "crypto"
  });
  const application = new ActivityApplication({
    activity: id(),
    volunteer: id(),
    status: "waitlisted"
  });
  const certificate = new Certificate({
    code: "VC-TEST",
    application: id(),
    volunteer: id(),
    activity: id(),
    verifiedHours: 0,
    issuedBy: id()
  });

  for (const [document, path] of [
    [campaign, "status"],
    [donation, "kind"],
    [application, "status"],
    [certificate, "verifiedHours"]
  ]) {
    await assert.rejects(document.validate(), (error) => {
      assert.ok(error.errors[path]);
      return true;
    });
  }
});
