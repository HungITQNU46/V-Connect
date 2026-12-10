const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const User = require("../src/models/User");
const Activity = require("../src/models/Activity");
const Registration = require("../src/models/Registration");
const SupportCampaign = require("../src/models/SupportCampaign");
const Contribution = require("../src/models/Contribution");
const Notification = require("../src/models/Notification");
const OrganizationKyc = require("../src/models/OrganizationKyc");
const vietqr = require("../src/utils/vietqr");

const id = () => new mongoose.Types.ObjectId();

test("User schema enforces valid role and organizationStatus enums", async () => {
  const invalidRole = new User({
    name: "Test User",
    email: "role@example.com",
    passwordHash: "scrypt$00$00",
    role: "superadmin"
  });
  await assert.rejects(invalidRole.validate(), (error) => {
    assert.ok(error.errors.role);
    return true;
  });

  const invalidOrgStatus = new User({
    name: "Test Org",
    email: "org@example.com",
    passwordHash: "scrypt$00$00",
    role: "organizer",
    organizationStatus: "banned"
  });
  await assert.rejects(invalidOrgStatus.validate(), (error) => {
    assert.ok(error.errors.organizationStatus);
    return true;
  });
});

test("Activity, Registration, SupportCampaign, Contribution, and Notification enforce enums", async () => {
  const activity = new Activity({
    organizer: id(),
    title: "Chiến dịch xanh",
    location: "Quy Nhơn",
    startDate: new Date("2026-12-20T08:00:00Z"),
    status: "archived"
  });
  const registration = new Registration({
    activity: id(),
    volunteer: id(),
    status: "waitlisted"
  });
  const campaign = new SupportCampaign({
    organizer: id(),
    title: "Tiếp sức mùa đông",
    deadline: new Date("2026-12-30T00:00:00Z"),
    status: "paid"
  });
  const contribution = new Contribution({
    campaign: id(),
    donorName: "Nguyễn Văn A",
    kind: "crypto"
  });
  const notification = new Notification({
    recipient: id(),
    type: "system"
  });

  for (const [doc, field] of [
    [activity, "status"],
    [registration, "status"],
    [campaign, "status"],
    [contribution, "kind"],
    [notification, "message"]
  ]) {
    await assert.rejects(doc.validate(), (error) => {
      assert.ok(error.errors[field]);
      return true;
    });
  }
});

test("VietQR NAPAS 247 builds valid EMVCo payload with exact CRC-16/CCITT-FALSE", () => {
  assert.equal(vietqr.crc16CcittFalse("123456789"), "29B1");
  const result = vietqr.buildVietQrPayload({
    bankBin: "970422",
    accountNumber: "0123456789",
    amount: 50000,
    description: "VCONNECT TEST"
  });
  assert.ok(result);
  assert.equal(result.bank.code, "MB");
  assert.ok(result.payload.startsWith("000201010212"));
  assert.ok(result.payload.includes("A000000727"));
  assert.ok(result.payload.includes("QRIBFTTA"));
  assert.match(result.payload, /6304[0-9A-F]{4}$/);
});

test("OrganizationKyc schema enforces organization types, MIME types, and 5MB file limit", async () => {
  const invalidType = new OrganizationKyc({
    organizer: id(),
    organizationType: "unknown_type"
  });
  await assert.rejects(invalidType.validate(), (error) => {
    assert.ok(error.errors.organizationType);
    return true;
  });

  const invalidDoc = new OrganizationKyc({
    organizer: id(),
    organizationType: "community_group",
    documents: [
      {
        slot: "cccd_front",
        label: "CCCD",
        fileName: "script.exe",
        mimeType: "application/x-msdownload",
        sizeBytes: 6 * 1024 * 1024,
        dataUrl: "data:application/pdf;base64,AA=="
      }
    ]
  });
  await assert.rejects(invalidDoc.validate(), (error) => {
    assert.ok(error.errors["documents.0.mimeType"]);
    assert.ok(error.errors["documents.0.sizeBytes"]);
    return true;
  });
});
