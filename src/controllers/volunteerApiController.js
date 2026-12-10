
const crypto = require("crypto");
const fs = require("fs/promises");
const path = require("path");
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
  optionalText,
  requiredText,
  stringArray,
  positiveInteger,
  escapeHtml
} = require("../utils/volunteerValidation");

const PROFILE_FIELDS = "name email role phone avatar bio volunteerProfile";
const PAGE_SIZE = 50;

// =========================
// HÀM HỖ TRỢ
// =========================

function objectId(value, label) {
  if (!mongoose.isValidObjectId(value)) {
    throw new HttpError(404, `${label} không tồn tại.`);
  }

  return value;
}

function pageOptions(query) {
  const page = Math.min(
    10000,
    Math.max(1, Number.parseInt(query.page, 10) || 1)
  );

  return {
    page,
    limit: PAGE_SIZE,
    skip: (page - 1) * PAGE_SIZE
  };
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function activeCampaignFilter() {
  const now = new Date();

  return {
    status: "open",
    $and: [
      {
        $or: [
          { startsAt: null },
          { startsAt: { $lte: now } }
        ]
      },
      {
        $or: [
          { endsAt: null },
          { endsAt: { $gte: now } }
        ]
      }
    ]
  };
}

function safeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || "",
    avatar: user.avatar || "",
    bio: user.bio || "",
    volunteerProfile: user.volunteerProfile || {}
  };
}

async function findOwnedDonation(id, userId) {
  objectId(id, "Khoản tiếp sức");

  const donation = await Donation.findOne({
    _id: id,
    donor: userId
  }).populate("campaign", "title receivingAddress");

  if (!donation) {
    throw new HttpError(404, "Không tìm thấy khoản tiếp sức.");
  }

  return donation;
}

function receiptData(donation) {
  if (donation.status !== "confirmed" || !donation.receiptCode) {
    throw new HttpError(
      409,
      "Biên nhận sẽ được cấp sau khi đơn vị tổ chức xác nhận đã nhận khoản tiếp sức."
    );
  }

  return {
    receiptCode: donation.receiptCode,
    campaign: donation.campaign?.title || "Chiến dịch tình nguyện",
    donorName: donation.donorName,
    kind: donation.kind,
    amount: donation.kind === "money" ? donation.amount : undefined,
    itemDescription:
      donation.kind === "in_kind"
        ? donation.itemDescription
        : undefined,
    quantity:
      donation.kind === "in_kind"
        ? donation.quantity
        : undefined,
    issuedAt: donation.reviewedAt
  };
}

function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh"
  });
}

function formatMoney(value) {
  return `${new Intl.NumberFormat("vi-VN").format(value || 0)} VNĐ`;
}

function downloadHtml(res, filename, title, content) {
  const html = `
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>${escapeHtml(title)}</title>
      <style>
        body {
          font-family: Arial, sans-serif;
          max-width: 800px;
          margin: 40px auto;
          padding: 30px;
          color: #222;
          line-height: 1.6;
        }
        h1 {
          text-align: center;
          color: #245c46;
        }
        .subtitle {
          text-align: center;
          color: #666;
          margin-bottom: 35px;
        }
        .content {
          border: 1px solid #ddd;
          padding: 25px;
          border-radius: 8px;
        }
        .row {
          margin: 12px 0;
        }
        .label {
          font-weight: bold;
        }
        .footer {
          margin-top: 35px;
          text-align: center;
          color: #666;
          font-size: 13px;
        }
        @media print {
          body {
            margin: 0;
            padding: 20px;
          }
        }
      </style>
    </head>
    <body>
      <h1>${escapeHtml(title)}</h1>
      <div class="subtitle">V-CONNECT - Kết nối tình nguyện</div>
      <div class="content">
        ${content}
      </div>
      <div class="footer">
        Tài liệu được tạo từ hệ thống V-CONNECT.
      </div>
    </body>
    </html>
  `;

  return res
    .status(200)
    .type("html")
    .attachment(filename)
    .send(html);
}

// =========================
// CONTROLLER VOLUNTEER
// =========================

module.exports = {

  // =========================
  // 1. HỒ SƠ TÌNH NGUYỆN VIÊN
  // =========================

  async getProfile(req, res) {
    const user = await User.findById(req.user._id)
      .select(PROFILE_FIELDS);

    if (!user) {
      throw new HttpError(404, "Không tìm thấy tài khoản.");
    }

    res.json({
      profile: safeUser(user)
    });
  },

  async updateProfile(req, res) {
    requireObject(req.body);

    if (Object.hasOwn(req.body, "email")) {
      throw new HttpError(
        400,
        "Không thể đổi email đăng nhập từ hồ sơ này."
      );
    }

    const updates = {};

    if (Object.hasOwn(req.body, "name")) {
      updates.name = requiredText(
        req.body.name,
        "Họ tên",
        80
      );
    }

    if (Object.hasOwn(req.body, "phone")) {
      updates.phone = optionalText(
        req.body.phone,
        "Số điện thoại",
        20
      );
    }

    if (Object.hasOwn(req.body, "bio")) {
      updates.bio = optionalText(
        req.body.bio,
        "Giới thiệu",
        1000
      );
    }

    const profileUpdates = {};

    if (Object.hasOwn(req.body, "region")) {
      profileUpdates["volunteerProfile.region"] =
        optionalText(req.body.region, "Khu vực", 120);
    }

    for (const field of [
      "skills",
      "interests",
      "availability",
      "availableRegions"
    ]) {
      if (Object.hasOwn(req.body, field)) {
        profileUpdates[`volunteerProfile.${field}`] =
          stringArray(
            req.body[field],
            field,
            field === "availability" ? 14 : 30,
            field === "availability" || field === "availableRegions"
              ? 120
              : 80
          );
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: {
          ...updates,
          ...profileUpdates
        }
      },
      {
        new: true,
        runValidators: true
      }
    ).select(PROFILE_FIELDS);

    if (!user) {
      throw new HttpError(404, "Không tìm thấy tài khoản.");
    }

    res.json({
      profile: safeUser(user)
    });
  },

  async updateAvatar(req, res) {
    requireObject(req.body);

    const dataUrl = req.body.dataUrl;

    if (
      typeof dataUrl !== "string" ||
      dataUrl.length > 1_500_000
    ) {
      throw new HttpError(
        400,
        "Ảnh đại diện không hợp lệ hoặc vượt quá 1 MB."
      );
    }

    const match =
      /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/
        .exec(dataUrl);

    if (!match) {
      throw new HttpError(
        400,
        "Chỉ hỗ trợ ảnh JPEG, PNG hoặc WebP."
      );
    }

    const buffer = Buffer.from(match[2], "base64");

    if (
      buffer.length === 0 ||
      buffer.length > 1_048_576
    ) {
      throw new HttpError(
        400,
        "Ảnh đại diện phải có kích thước tối đa 1 MB."
      );
    }

    const extension =
      match[1] === "jpeg" ? "jpg" : match[1];

    const signatures = {
      jpg:
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff,

      png: buffer
        .subarray(0, 8)
        .equals(
          Buffer.from([
            137, 80, 78, 71, 13, 10, 26, 10
          ])
        ),

      webp:
        buffer.toString("ascii", 0, 4) === "RIFF" &&
        buffer.toString("ascii", 8, 12) === "WEBP"
    };

    if (!signatures[extension]) {
      throw new HttpError(
        400,
        "Nội dung tệp không khớp với định dạng ảnh."
      );
    }

    const filename =
      `${crypto.randomUUID()}.${extension}`;

    const directory = path.join(
      __dirname,
      "..",
      "..",
      "uploads",
      "images"
    );

    await fs.mkdir(directory, {
      recursive: true
    });

    await fs.writeFile(
      path.join(directory, filename),
      buffer,
      { flag: "wx" }
    );

    const avatar = `/uploads/images/${filename}`;

    const user = await User.findByIdAndUpdate(
      req.user._id,
      {
        $set: { avatar }
      },
      { new: true }
    ).select(PROFILE_FIELDS);

    if (!user) {
      throw new HttpError(404, "Không tìm thấy tài khoản.");
    }

    res.json({
      profile: safeUser(user)
    });
  },

  // =========================
  // 2. HOẠT ĐỘNG TÌNH NGUYỆN
  // =========================

  async listActivities(req, res) {
    const { page, limit, skip } = pageOptions(req.query);
    const now = new Date();

    const filter = {
      status: "open",
      endDate: { $gte: now }
    };

    if (req.query.location) {
      filter.location =
        String(req.query.location).slice(0, 200);
    }

    if (req.query.category) {
      filter.category =
        String(req.query.category).slice(0, 100);
    }

    if (req.query.startDate) {
      const start = new Date(
        String(req.query.startDate)
      );

      if (Number.isNaN(start.getTime())) {
        throw new HttpError(
          400,
          "Ngày bắt đầu không hợp lệ."
        );
      }

      filter.startDate = {
        ...filter.startDate,
        $gte: start
      };
    }

    if (req.query.endDate) {
      const end = new Date(
        String(req.query.endDate)
      );

      if (Number.isNaN(end.getTime())) {
        throw new HttpError(
          400,
          "Ngày kết thúc không hợp lệ."
        );
      }

      filter.startDate = {
        ...filter.startDate,
        $lte: end
      };
    }

    if (req.query.q) {
      const keyword = escapeRegex(
        String(req.query.q).trim().slice(0, 100)
      );

      filter.$or = [
        { title: new RegExp(keyword, "i") },
        { description: new RegExp(keyword, "i") },
        { requiredSkills: new RegExp(keyword, "i") }
      ];
    }

    const [activities, total] = await Promise.all([
      VolunteerActivity.find(filter)
        .populate("organizer", "name organizationName")
        .sort({ startDate: 1 })
        .skip(skip)
        .limit(limit),

      VolunteerActivity.countDocuments(filter)
    ]);

    const normalizedActivities = activities.map(
      (activity) => {
        const data = activity.toObject();

        return {
          ...data,
          startsAt: data.startDate || data.startsAt,
          endsAt: data.endDate || data.endsAt,
          capacity: data.totalNeeded ?? data.capacity
        };
      }
    );

    res.json({
      activities: normalizedActivities,
      pagination: {
        page,
        limit,
        total
      }
    });
  },

  async getActivity(req, res) {
    const activityId = objectId(
      req.params.activityId,
      "Hoạt động"
    );

    const activity = await VolunteerActivity.findById(
      activityId
    ).populate(
      "organizer",
      "name organizationName"
    );

    if (!activity) {
      throw new HttpError(
        404,
        "Không tìm thấy hoạt động."
      );
    }

    const data = activity.toObject();

    res.json({
      activity: {
        ...data,
        startsAt: data.startDate || data.startsAt,
        endsAt: data.endDate || data.endsAt,
        capacity: data.totalNeeded ?? data.capacity
      }
    });
  },

  async registerForActivity(req, res) {
    const activityId = objectId(
      req.params.activityId,
      "Hoạt động"
    );

    const volunteerId = req.user._id;

    const activity = await VolunteerActivity.findById(
      activityId
    );

    if (!activity) {
      throw new HttpError(
        404,
        "Không tìm thấy hoạt động."
      );
    }

    if (activity.status !== "open") {
      throw new HttpError(
        400,
        "Hoạt động hiện không mở đăng ký."
      );
    }

    const endDate =
      activity.endDate || activity.endsAt;

    if (
      endDate &&
      new Date(endDate) < new Date()
    ) {
      throw new HttpError(
        400,
        "Hoạt động đã kết thúc, không thể đăng ký."
      );
    }

    const existingApplication =
      await ActivityApplication.findOne({
        activity: activityId,
        volunteer: volunteerId
      });

    if (
      existingApplication &&
      existingApplication.status !== "cancelled"
    ) {
      throw new HttpError(
        409,
        "Bạn đã đăng ký hoạt động này rồi."
      );
    }

    const capacity =
      activity.totalNeeded ?? activity.capacity;

    if (
      Number.isFinite(capacity) &&
      capacity > 0
    ) {
      const currentApplications =
        await ActivityApplication.countDocuments({
          activity: activityId,
          status: {
            $in: ["pending", "approved"]
          }
        });

      if (currentApplications >= capacity) {
        throw new HttpError(
          409,
          "Hoạt động đã đủ số lượng tình nguyện viên."
        );
      }
    }

    let application;

    if (existingApplication) {
      existingApplication.status = "pending";
      existingApplication.assignedTasks = [];
      existingApplication.reviewNote = undefined;
      existingApplication.reviewedBy = undefined;
      existingApplication.reviewedAt = undefined;

      application = await existingApplication.save();
    } else {
      application = await ActivityApplication.create({
        activity: activityId,
        volunteer: volunteerId,
        status: "pending"
      });
    }

    res.status(201).json({
      message: "Đăng ký tham gia hoạt động thành công.",
      application
    });
  },

  async cancelRegistration(req, res) {
    const activityId = objectId(
      req.params.activityId,
      "Hoạt động"
    );

    const volunteerId = req.user._id;

    const application =
      await ActivityApplication.findOne({
        activity: activityId,
        volunteer: volunteerId,
        status: {
          $in: ["pending", "approved"]
        }
      });

    if (!application) {
      throw new HttpError(
        404,
        "Không tìm thấy đăng ký để hủy."
      );
    }

    const wasApproved =
      application.status === "approved";

    application.status = "cancelled";

    await application.save();

    if (wasApproved) {
      await VolunteerActivity.updateOne(
        {
          _id: activityId,
          approvedCount: { $gt: 0 }
        },
        {
          $inc: { approvedCount: -1 }
        }
      );
    }

    res.json({
      message: "Đã hủy đăng ký hoạt động.",
      application
    });
  },

  async listRegistrations(req, res) {
    const { page, limit, skip } =
      pageOptions(req.query);

    const filter = {
      volunteer: req.user._id
    };

    const [registrations, total] =
      await Promise.all([
        ActivityApplication.find(filter)
          .populate(
            "activity",
            "title description location category startDate endDate totalNeeded status coverImage"
          )
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit),

        ActivityApplication.countDocuments(filter)
      ]);

    res.json({
      registrations,
      pagination: {
        page,
        limit,
        total
      }
    });
  },

  // =========================
  // 3. CHIẾN DỊCH TIẾP SỨC
  // =========================

  async listCampaigns(req, res) {
    const { page, limit, skip } =
      pageOptions(req.query);

    const filter = activeCampaignFilter();

    if (req.query.category) {
      filter.category =
        String(req.query.category).slice(0, 100);
    }

    if (req.query.location) {
      filter.location =
        String(req.query.location).slice(0, 200);
    }

    if (req.query.q) {
      const keyword = escapeRegex(
        String(req.query.q).trim().slice(0, 100)
      );

      filter.$or = [
        { title: new RegExp(keyword, "i") },
        { description: new RegExp(keyword, "i") },
        { situation: new RegExp(keyword, "i") },
        { location: new RegExp(keyword, "i") }
      ];
    }

    const [campaigns, total] = await Promise.all([
      Campaign.find(filter)
        .populate("organizer", "name organizationName")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Campaign.countDocuments(filter)
    ]);

    res.json({
      campaigns,
      pagination: {
        page,
        limit,
        total
      }
    });
  },

  async getCampaign(req, res) {
    const campaignId = objectId(
      req.params.campaignId,
      "Chiến dịch"
    );

    const campaign = await Campaign.findById(
      campaignId
    ).populate(
      "organizer",
      "name organizationName"
    );

    if (!campaign) {
      throw new HttpError(
        404,
        "Không tìm thấy chiến dịch."
      );
    }

    res.json({
      campaign
    });
  },

  // =========================
  // 4. ĐÓNG GÓP / TIẾP SỨC
  // =========================

  async createDonation(req, res) {
    requireObject(req.body);

    const campaignId = objectId(
      req.params.campaignId,
      "Chiến dịch"
    );

    const campaign = await Campaign.findOne({
      _id: campaignId,
      ...activeCampaignFilter()
    });

    if (!campaign) {
      throw new HttpError(
        404,
        "Chiến dịch không tồn tại hoặc hiện không nhận tiếp sức."
      );
    }

    const kind = requiredText(
      req.body.kind,
      "Hình thức tiếp sức",
      20
    );

    if (!["money", "in_kind"].includes(kind)) {
      throw new HttpError(
        400,
        "Hình thức tiếp sức không hợp lệ."
      );
    }

    const user = await User.findById(
      req.user._id
    ).select("name");

    if (!user) {
      throw new HttpError(
        404,
        "Không tìm thấy tài khoản."
      );
    }

    const donationData = {
      campaign: campaignId,
      donor: req.user._id,
      kind,
      donorName: requiredText(
        user.name,
        "Họ tên người tiếp sức",
        80
      )
    };

    if (kind === "money") {
      donationData.amount = positiveInteger(
        req.body.amount,
        "Số tiền tiếp sức",
        1000000000000,
        10000
      );
    }

    if (kind === "in_kind") {
      donationData.itemDescription = requiredText(
        req.body.itemDescription,
        "Mô tả hiện vật",
        1000
      );

      donationData.quantity = positiveInteger(
        req.body.quantity,
        "Số lượng hiện vật",
        100000,
        1
      );
    }

    const donation = await Donation.create(
      donationData
    );

    res.status(201).json({
      message: "Đã gửi thông tin tiếp sức thành công.",
      donation
    });
  },

  async listDonations(req, res) {
    const { page, limit, skip } =
      pageOptions(req.query);

    const filter = {
      donor: req.user._id
    };

    const [donations, total] = await Promise.all([
      Donation.find(filter)
        .populate(
          "campaign",
          "title location receivingAddress status"
        )
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Donation.countDocuments(filter)
    ]);

    res.json({
      donations,
      pagination: {
        page,
        limit,
        total
      }
    });
  },

  async getReceipt(req, res) {
    const donation = await findOwnedDonation(
      req.params.donationId,
      req.user._id
    );

    res.json({
      receipt: receiptData(donation)
    });
  },

  async downloadReceipt(req, res) {
    const donation = await findOwnedDonation(
      req.params.donationId,
      req.user._id
    );

    const receipt = receiptData(donation);

    const details =
      receipt.kind === "money"
        ? `
          <div class="row">
            <span class="label">Số tiền:</span>
            ${escapeHtml(formatMoney(receipt.amount))}
          </div>
        `
        : `
          <div class="row">
            <span class="label">Hiện vật:</span>
            ${escapeHtml(receipt.itemDescription)}
          </div>
          <div class="row">
            <span class="label">Số lượng:</span>
            ${escapeHtml(receipt.quantity)}
          </div>
        `;

    const content = `
      <div class="row">
        <span class="label">Mã biên nhận:</span>
        ${escapeHtml(receipt.receiptCode)}
      </div>
      <div class="row">
        <span class="label">Người tiếp sức:</span>
        ${escapeHtml(receipt.donorName)}
      </div>
      <div class="row">
        <span class="label">Chiến dịch:</span>
        ${escapeHtml(receipt.campaign)}
      </div>
      ${details}
      <div class="row">
        <span class="label">Ngày xác nhận:</span>
        ${escapeHtml(formatDate(receipt.issuedAt))}
      </div>
      <div class="row">
        <span class="label">Trạng thái:</span>
        Đã được xác nhận
      </div>
    `;

    const filename =
      `bien-nhan-${String(receipt.receiptCode).replace(/[^a-zA-Z0-9_-]/g, "-")}.html`;

    downloadHtml(
      res,
      filename,
      "BIÊN NHẬN TIẾP SỨC",
      content
    );
  },

  // =========================
  // 5. HÀNH TRÌNH TÌNH NGUYỆN
  // =========================

  async getJourney(req, res) {
    const volunteerId = req.user._id;

    const [
      totalApplications,
      pendingApplications,
      approvedApplications,
      completedApplications,
      totalDonations,
      confirmedDonations,
      totalCertificates,
      moneyResult,
      recentApplications,
      recentDonations,
      recentCertificates
    ] = await Promise.all([
      ActivityApplication.countDocuments({
        volunteer: volunteerId
      }),

      ActivityApplication.countDocuments({
        volunteer: volunteerId,
        status: "pending"
      }),

      ActivityApplication.countDocuments({
        volunteer: volunteerId,
        status: "approved"
      }),

      ActivityApplication.countDocuments({
        volunteer: volunteerId,
        status: "completed"
      }),

      Donation.countDocuments({
        donor: volunteerId
      }),

      Donation.countDocuments({
        donor: volunteerId,
        status: "confirmed"
      }),

      Certificate.countDocuments({
        volunteer: volunteerId
      }),

      Donation.aggregate([
        {
          $match: {
            donor: new mongoose.Types.ObjectId(
              String(volunteerId)
            ),
            status: "confirmed",
            kind: "money"
          }
        },
        {
          $group: {
            _id: null,
            total: { $sum: "$amount" }
          }
        }
      ]),

      ActivityApplication.find({
        volunteer: volunteerId
      })
        .populate(
          "activity",
          "title location category startDate endDate status coverImage"
        )
        .sort({ createdAt: -1 })
        .limit(10),

      Donation.find({
        donor: volunteerId
      })
        .populate(
          "campaign",
          "title location status"
        )
        .sort({ createdAt: -1 })
        .limit(10),

      Certificate.find({
        volunteer: volunteerId
      })
        .populate(
          "activity",
          "title location startDate endDate"
        )
        .sort({ issuedAt: -1 })
        .limit(10)
    ]);

    const totalMoneyDonated =
      moneyResult[0]?.total || 0;

    res.json({
      journey: {
        summary: {
          totalApplications,
          pendingApplications,
          approvedApplications,
          completedApplications,
          totalDonations,
          confirmedDonations,
          totalCertificates,
          totalMoneyDonated
        },

        recentApplications,
        recentDonations,
        recentCertificates
      }
    });
  },

  // =========================
  // 6. GIẤY CHỨNG NHẬN
  // =========================

  async listCertificates(req, res) {
    const { page, limit, skip } =
      pageOptions(req.query);

    const filter = {
      volunteer: req.user._id
    };

    const [certificates, total] = await Promise.all([
      Certificate.find(filter)
        .populate(
          "activity",
          "title location startDate endDate"
        )
        .populate(
          "issuedBy",
          "name organizationName"
        )
        .sort({ issuedAt: -1 })
        .skip(skip)
        .limit(limit),

      Certificate.countDocuments(filter)
    ]);

    res.json({
      certificates,
      pagination: {
        page,
        limit,
        total
      }
    });
  },

  async downloadCertificate(req, res) {
    const certificateId = objectId(
      req.params.certificateId,
      "Giấy chứng nhận"
    );

    const certificate = await Certificate.findOne({
      _id: certificateId,
      volunteer: req.user._id
    })
      .populate(
        "activity",
        "title location startDate endDate"
      )
      .populate(
        "volunteer",
        "name"
      )
      .populate(
        "issuedBy",
        "name organizationName"
      );

    if (!certificate) {
      throw new HttpError(
        404,
        "Không tìm thấy giấy chứng nhận."
      );
    }

    const skills =
      Array.isArray(certificate.verifiedSkills) &&
      certificate.verifiedSkills.length > 0
        ? certificate.verifiedSkills
            .map((skill) => escapeHtml(skill))
            .join(", ")
        : "Chưa cập nhật";

    const content = `
      <div class="row">
        <span class="label">Mã chứng nhận:</span>
        ${escapeHtml(certificate.code)}
      </div>

      <div class="row">
        <span class="label">Tình nguyện viên:</span>
        ${escapeHtml(certificate.volunteer?.name || "—")}
      </div>

      <div class="row">
        <span class="label">Hoạt động:</span>
        ${escapeHtml(certificate.activity?.title || "—")}
      </div>

      <div class="row">
        <span class="label">Địa điểm:</span>
        ${escapeHtml(certificate.activity?.location || "—")}
      </div>

      <div class="row">
        <span class="label">Số giờ tình nguyện:</span>
        ${escapeHtml(certificate.verifiedHours)} giờ
      </div>

      <div class="row">
        <span class="label">Kỹ năng được xác nhận:</span>
        ${skills}
      </div>

      <div class="row">
        <span class="label">Người cấp:</span>
        ${escapeHtml(certificate.issuedBy?.name || "—")}
      </div>

      <div class="row">
        <span class="label">Ngày cấp:</span>
        ${escapeHtml(formatDate(certificate.issuedAt))}
      </div>
    `;

    const filename =
      `chung-nhan-${String(certificate.code).replace(/[^a-zA-Z0-9_-]/g, "-")}.html`;

    downloadHtml(
      res,
      filename,
      "GIẤY CHỨNG NHẬN TÌNH NGUYỆN",
      content
    );
  }
};
