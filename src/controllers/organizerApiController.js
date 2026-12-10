const crypto = require("crypto");
const mongoose = require("mongoose");
const ActivityApplication = require("../models/ActivityApplication");
const Campaign = require("../models/Campaign");
const Certificate = require("../models/Certificate");
const Donation = require("../models/Donation");
const VolunteerActivity = require("../models/VolunteerActivity");
const User = require("../models/User");
const HttpError = require("../utils/httpError");
const {
  requireObject,
  requiredText,
  optionalText,
  stringArray,
  dateValue,
  positiveNumber,
  positiveInteger,
  safeDocumentUrl
} = require("../utils/volunteerValidation");

const ACTIVITY_STATUSES = ["draft", "open", "closed", "cancelled", "completed"];
const CAMPAIGN_STATUSES = ["draft", "open", "closed", "completed"];

function objectId(value, label) {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(404, `${label} không tồn tại.`);
  return value;
}

function parseTasks(value) {
  if (!Array.isArray(value) || value.length > 100) {
    throw new HttpError(400, "Danh sách nhiệm vụ không hợp lệ.");
  }
  return value.map((task) => {
    requireObject(task);
    return {
      title: requiredText(task.title, "Tên nhiệm vụ", 160),
      description: optionalText(task.description, "Mô tả nhiệm vụ", 2000) || "",
      requiredSkills: stringArray(task.requiredSkills || [], "Kỹ năng nhiệm vụ", 30, 80)
    };
  });
}

function validateActivityDates(startsAt, endsAt, registrationOpensAt, registrationClosesAt) {
  if (endsAt <= startsAt) throw new HttpError(400, "Thời gian kết thúc phải sau thời gian bắt đầu.");
  if (registrationClosesAt < registrationOpensAt || registrationClosesAt > startsAt) {
    throw new HttpError(400, "Thời gian đóng đăng ký phải sau lúc mở và không muộn hơn giờ bắt đầu.");
  }
}

function validateCampaignDates(startsAt, endsAt) {
  if (startsAt && endsAt && endsAt < startsAt) {
    throw new HttpError(400, "Ngày kết thúc chiến dịch phải sau ngày bắt đầu.");
  }
}

async function ownedActivity(id, organizerId) {
  objectId(id, "Hoạt động");
  const activity = await VolunteerActivity.findOne({ _id: id, organizer: organizerId });
  if (!activity) throw new HttpError(404, "Không tìm thấy hoạt động.");
  return activity;
}

async function ownedCampaign(id, organizerId) {
  objectId(id, "Chiến dịch");
  const campaign = await Campaign.findOne({ _id: id, organizer: organizerId });
  if (!campaign) throw new HttpError(404, "Không tìm thấy chiến dịch.");
  return campaign;
}

module.exports = {
  async listActivities(req, res) {
    const activities = await VolunteerActivity.find({ organizer: req.user._id })
      .sort({ createdAt: -1 });
    res.json({ activities });
  },

  async createActivity(req, res) {
    requireObject(req.body);
    const status = req.body.status === undefined ? "draft" : req.body.status;
    if (!ACTIVITY_STATUSES.includes(status)) throw new HttpError(400, "Trạng thái hoạt động không hợp lệ.");
    const startsAt = dateValue(req.body.startsAt, "Thời gian bắt đầu");
    const endsAt = dateValue(req.body.endsAt, "Thời gian kết thúc");
    const registrationOpensAt = dateValue(req.body.registrationOpensAt, "Thời gian mở đăng ký", true) || new Date();
    const registrationClosesAt = dateValue(req.body.registrationClosesAt, "Thời gian đóng đăng ký");
    validateActivityDates(startsAt, endsAt, registrationOpensAt, registrationClosesAt);

    const activity = await VolunteerActivity.create({
      title: requiredText(req.body.title, "Tên hoạt động", 160),
      description: requiredText(req.body.description, "Mô tả hoạt động", 5000),
      organizer: req.user._id,
      location: requiredText(req.body.location, "Địa điểm", 200),
      category: requiredText(req.body.category, "Lĩnh vực", 100),
      startsAt,
      endsAt,
      registrationOpensAt,
      registrationClosesAt,
      capacity: positiveInteger(req.body.capacity, "Số lượng tình nguyện viên", 100000),
      requiredSkills: stringArray(req.body.requiredSkills || [], "Kỹ năng yêu cầu", 30, 80),
      tasks: req.body.tasks === undefined ? [] : parseTasks(req.body.tasks),
      status
    });
    res.status(201).json({ activity });
  },

  async updateActivity(req, res) {
    requireObject(req.body);
    const activity = await ownedActivity(req.params.activityId, req.user._id);
    const updates = {};
    const textFields = {
      title: 160,
      description: 5000,
      location: 200,
      category: 100
    };
    for (const [field, maxLength] of Object.entries(textFields)) {
      if (Object.hasOwn(req.body, field)) {
        updates[field] = requiredText(req.body[field], field, maxLength);
      }
    }
    for (const field of ["startsAt", "endsAt", "registrationOpensAt", "registrationClosesAt"]) {
      if (Object.hasOwn(req.body, field)) updates[field] = dateValue(req.body[field], field);
    }
    const dates = {
      startsAt: updates.startsAt || activity.startsAt,
      endsAt: updates.endsAt || activity.endsAt,
      registrationOpensAt: updates.registrationOpensAt || activity.registrationOpensAt,
      registrationClosesAt: updates.registrationClosesAt || activity.registrationClosesAt
    };
    validateActivityDates(dates.startsAt, dates.endsAt, dates.registrationOpensAt, dates.registrationClosesAt);

    if (Object.hasOwn(req.body, "capacity")) {
      updates.capacity = positiveInteger(req.body.capacity, "Số lượng tình nguyện viên", 100000);
      if (updates.capacity < activity.approvedCount) {
        throw new HttpError(409, "Số lượng mới không thể thấp hơn số tình nguyện viên đã được duyệt.");
      }
    }
    if (Object.hasOwn(req.body, "requiredSkills")) {
      updates.requiredSkills = stringArray(req.body.requiredSkills, "Kỹ năng yêu cầu", 30, 80);
    }
    if (Object.hasOwn(req.body, "tasks")) updates.tasks = parseTasks(req.body.tasks);
    if (Object.hasOwn(req.body, "status")) {
      if (!ACTIVITY_STATUSES.includes(req.body.status)) throw new HttpError(400, "Trạng thái hoạt động không hợp lệ.");
      updates.status = req.body.status;
    }

    Object.assign(activity, updates);
    await activity.save();
    res.json({ activity });
  },

  async listApplications(req, res) {
    const activity = await ownedActivity(req.params.activityId, req.user._id);
    const applications = await ActivityApplication.find({ activity: activity._id })
      .populate("volunteer", "name email phone avatar volunteerProfile")
      .sort({ createdAt: -1 });
    res.json({ applications });
  },

  async reviewApplication(req, res) {
    requireObject(req.body);
    const activity = await ownedActivity(req.params.activityId, req.user._id);
    objectId(req.params.applicationId, "Hồ sơ đăng ký");
    const decision = req.body.status;
    if (!["approved", "rejected"].includes(decision)) {
      throw new HttpError(400, "Trạng thái xét duyệt chỉ được là approved hoặc rejected.");
    }
    const reviewNote = optionalText(req.body.reviewNote, "Ghi chú xét duyệt", 1000);
    let reservedSeat = false;
    if (decision === "approved") {
      const reservation = await VolunteerActivity.updateOne(
        {
          _id: activity._id,
          status: { $in: ["open", "closed"] },
          $expr: { $lt: ["$approvedCount", "$capacity"] }
        },
        { $inc: { approvedCount: 1 } }
      );
      if (!reservation.modifiedCount) {
        throw new HttpError(409, "Hoạt động đã đủ chỗ hoặc không còn mở.");
      }
      reservedSeat = true;
    }

    let application;
    try {
      application = await ActivityApplication.findOneAndUpdate(
        { _id: req.params.applicationId, activity: activity._id, status: "pending" },
        {
          $set: {
            status: decision,
            ...(reviewNote !== undefined ? { reviewNote } : {}),
            reviewedBy: req.user._id,
            reviewedAt: new Date()
          }
        },
        { new: true }
      );
    } catch (error) {
      if (reservedSeat) await VolunteerActivity.updateOne({ _id: activity._id }, { $inc: { approvedCount: -1 } });
      throw error;
    }
    if (!application) {
      if (reservedSeat) await VolunteerActivity.updateOne({ _id: activity._id }, { $inc: { approvedCount: -1 } });
      throw new HttpError(409, "Hồ sơ đã được xử lý hoặc không còn ở trạng thái chờ duyệt.");
    }
    res.json({ application });
  },

  async assignTasks(req, res) {
    requireObject(req.body);
    const activity = await ownedActivity(req.params.activityId, req.user._id);
    objectId(req.params.applicationId, "Hồ sơ đăng ký");
    if (!Array.isArray(req.body.taskIds) || req.body.taskIds.length > 100) {
      throw new HttpError(400, "Danh sách nhiệm vụ được giao không hợp lệ.");
    }
    const taskIds = [...new Set(req.body.taskIds.map((id) => {
      if (!mongoose.isValidObjectId(id)) throw new HttpError(400, "Mã nhiệm vụ không hợp lệ.");
      return String(id);
    }))];
    const allowedTaskIds = new Set(activity.tasks.map((task) => String(task._id)));
    if (taskIds.some((id) => !allowedTaskIds.has(id))) {
      throw new HttpError(400, "Nhiệm vụ được giao không thuộc hoạt động này.");
    }

    const application = await ActivityApplication.findOneAndUpdate(
      {
        _id: req.params.applicationId,
        activity: activity._id,
        status: { $in: ["approved", "completed"] }
      },
      {
        $set: {
          assignedTasks: taskIds.map((taskId) => ({ taskId, status: "assigned" }))
        }
      },
      { new: true }
    );
    if (!application) throw new HttpError(404, "Không tìm thấy hồ sơ đã được duyệt.");
    res.json({ application });
  },

  async completeApplication(req, res) {
    requireObject(req.body);
    const activity = await ownedActivity(req.params.activityId, req.user._id);
    objectId(req.params.applicationId, "Hồ sơ đăng ký");
    const application = await ActivityApplication.findOne({
      _id: req.params.applicationId,
      activity: activity._id,
      status: "approved"
    });
    if (!application) throw new HttpError(409, "Chỉ có thể xác nhận hoàn thành hồ sơ đã được duyệt.");

    const verifiedHours = positiveNumber(req.body.verifiedHours, "Số giờ tình nguyện", 720, 0.5);
    const verifiedSkills = stringArray(req.body.verifiedSkills || [], "Kỹ năng được xác nhận", 30, 80);
    const certificateCode = `VC-${crypto.randomBytes(8).toString("hex").toUpperCase()}`;
    let certificate;
    try {
      certificate = await Certificate.create({
        code: certificateCode,
        application: application._id,
        volunteer: application.volunteer,
        activity: activity._id,
        verifiedHours,
        verifiedSkills,
        issuedBy: req.user._id
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      certificate = await Certificate.findOne({ application: application._id });
      if (!certificate) throw error;
    }

    const completed = await ActivityApplication.findOneAndUpdate(
      { _id: application._id, status: "approved" },
      { $set: { status: "completed" } },
      { new: true }
    );
    if (!completed) throw new HttpError(409, "Hồ sơ đã được hoàn tất đồng thời.");

    await User.updateOne(
      { _id: application.volunteer },
      { $addToSet: { "volunteerProfile.verifiedSkills": { $each: certificate.verifiedSkills } } }
    );
    res.json({ application: completed, certificate });
  },

  async listCampaigns(req, res) {
    const campaigns = await Campaign.find({ organizer: req.user._id }).sort({ createdAt: -1 });
    res.json({ campaigns });
  },

  async createCampaign(req, res) {
    requireObject(req.body);
    const paymentDetails = parsePaymentDetails(req.body.paymentDetails);
    const status = req.body.status === undefined ? "draft" : req.body.status;
    if (!CAMPAIGN_STATUSES.includes(status)) throw new HttpError(400, "Trạng thái chiến dịch không hợp lệ.");
    const startsAt = dateValue(req.body.startsAt, "Ngày bắt đầu", true);
    const endsAt = dateValue(req.body.endsAt, "Ngày kết thúc", true);
    validateCampaignDates(startsAt, endsAt);
    const campaign = await Campaign.create({
      title: requiredText(req.body.title, "Tên chiến dịch", 160),
      description: requiredText(req.body.description, "Mô tả chiến dịch", 3000),
      situation: optionalText(req.body.situation, "Hoàn cảnh", 5000) || "",
      category: optionalText(req.body.category, "Lĩnh vực", 100) || "",
      location: optionalText(req.body.location, "Khu vực", 200) || "",
      receivingAddress: optionalText(req.body.receivingAddress, "Địa chỉ tiếp nhận", 500) || "",
      targetAmount: positiveInteger(req.body.targetAmount, "Mục tiêu gây quỹ", 1000000000000),
      organizer: req.user._id,
      status,
      startsAt,
      endsAt,
      paymentDetails
    });
    res.status(201).json({ campaign });
  },

  async updateCampaign(req, res) {
    requireObject(req.body);
    const campaign = await ownedCampaign(req.params.campaignId, req.user._id);
    const updates = {};
    const fields = {
      title: 160,
      description: 3000,
      situation: 5000,
      category: 100,
      location: 200,
      receivingAddress: 500
    };
    for (const [field, maxLength] of Object.entries(fields)) {
      if (Object.hasOwn(req.body, field)) {
        updates[field] = field === "title" || field === "description"
          ? requiredText(req.body[field], field, maxLength)
          : optionalText(req.body[field], field, maxLength);
      }
    }
    if (Object.hasOwn(req.body, "targetAmount")) {
      updates.targetAmount = positiveInteger(req.body.targetAmount, "Mục tiêu gây quỹ", 1000000000000);
    }
    if (Object.hasOwn(req.body, "startsAt")) updates.startsAt = dateValue(req.body.startsAt, "Ngày bắt đầu", true);
    if (Object.hasOwn(req.body, "endsAt")) updates.endsAt = dateValue(req.body.endsAt, "Ngày kết thúc", true);
    validateCampaignDates(updates.startsAt || campaign.startsAt, updates.endsAt || campaign.endsAt);
    if (Object.hasOwn(req.body, "paymentDetails")) updates.paymentDetails = parsePaymentDetails(req.body.paymentDetails);
    if (Object.hasOwn(req.body, "status")) {
      if (!CAMPAIGN_STATUSES.includes(req.body.status)) throw new HttpError(400, "Trạng thái chiến dịch không hợp lệ.");
      updates.status = req.body.status;
    }
    Object.assign(campaign, updates);
    await campaign.save();
    res.json({ campaign });
  },

  async addTransparencyEntry(req, res) {
    requireObject(req.body);
    const campaign = await ownedCampaign(req.params.campaignId, req.user._id);
    if (!["statement", "disbursement", "update"].includes(req.body.type)) {
      throw new HttpError(400, "Loại cập nhật minh bạch không hợp lệ.");
    }
    const entry = {
      type: req.body.type,
      title: requiredText(req.body.title, "Tiêu đề", 160),
      description: optionalText(req.body.description, "Mô tả", 2000) || "",
      documentUrl: safeDocumentUrl(req.body.documentUrl),
      ...(req.body.amount !== undefined ? { amount: positiveInteger(req.body.amount, "Số tiền", 1000000000000, 0) } : {})
    };
    campaign.transparency.push(entry);
    await campaign.save();
    res.status(201).json({ entry: campaign.transparency[campaign.transparency.length - 1] });
  },

  async listCampaignDonations(req, res) {
    const campaign = await ownedCampaign(req.params.campaignId, req.user._id);
    const donations = await Donation.find({ campaign: campaign._id })
      .populate("donor", "name email phone")
      .sort({ createdAt: -1 });
    res.json({ donations });
  },

  async reviewDonation(req, res) {
    requireObject(req.body);
    const campaign = await ownedCampaign(req.params.campaignId, req.user._id);
    objectId(req.params.donationId, "Khoản tiếp sức");
    if (!["confirmed", "rejected"].includes(req.body.status)) {
      throw new HttpError(400, "Trạng thái xử lý chỉ được là confirmed hoặc rejected.");
    }
    const reviewNote = optionalText(req.body.reviewNote, "Ghi chú xử lý", 1000);
    const donation = await Donation.findOneAndUpdate(
      {
        _id: req.params.donationId,
        campaign: campaign._id,
        status: "pending"
      },
      {
        $set: {
          status: req.body.status,
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
          ...(reviewNote !== undefined ? { reviewNote } : {}),
          ...(req.body.status === "confirmed"
            ? { receiptCode: `VCR-${crypto.randomBytes(8).toString("hex").toUpperCase()}` }
            : {})
        }
      },
      { new: true }
    );
    if (!donation) throw new HttpError(409, "Khoản tiếp sức không tồn tại hoặc đã được xử lý.");
    res.json({ donation });
  }
};

function parsePaymentDetails(value) {
  if (value === undefined) return {};
  requireObject(value);
  return {
    bankName: optionalText(value.bankName, "Tên ngân hàng", 120) || "",
    bankCode: optionalText(value.bankCode, "Mã ngân hàng", 30) || "",
    accountName: optionalText(value.accountName, "Tên tài khoản", 120) || "",
    accountNumber: optionalText(value.accountNumber, "Số tài khoản", 40) || ""
  };
}
