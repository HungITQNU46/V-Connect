const crypto = require("crypto");
const mongoose = require("mongoose");
const Contribution = require("../models/Contribution");
const Notification = require("../models/Notification");
const SupportCampaign = require("../models/SupportCampaign");
const User = require("../models/User");
const {
  extractPaymentCode,
  extractCampaignSuffix,
  recalculateCampaignProgress,
  confirmContributionRecord
} = require("../utils/donationReconcile");

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function readWebhookApiKey(req) {
  const authHeader = String(req.headers.authorization || "").trim();
  if (/^(Apikey|Bearer)\s+/i.test(authHeader)) {
    return authHeader.replace(/^(Apikey|Bearer)\s+/i, "").trim();
  }
  if (req.headers["x-api-key"]) return String(req.headers["x-api-key"]).trim();
  if (req.headers["secure-token"]) return String(req.headers["secure-token"]).trim();
  if (req.query && req.query.key) return String(req.query.key).trim();
  return "";
}

function normalizeWebhookTransactions(body) {
  // Hỗ trợ cả định dạng SePay (object đơn lẻ) và Casso (mảng body.data)
  if (Array.isArray(body?.data)) {
    return body.data.map((tx) => ({
      isIncoming: Number(tx.amount) > 0,
      amount: Math.round(Number(tx.amount) || 0),
      content: String(tx.description || tx.content || "").trim(),
      referenceCode: String(tx.tid || tx.id || tx.referenceCode || "").trim(),
      accountNumber: String(tx.bankSubAccId || tx.accountNumber || "").trim(),
      gateway: String(tx.bankName || tx.gateway || "").trim()
    }));
  }

  if (body && typeof body === "object") {
    const transferType = String(body.transferType || "in").toLowerCase();
    const amount = Math.round(Number(body.transferAmount ?? body.amount) || 0);
    return [
      {
        isIncoming: transferType === "in" && amount > 0,
        amount,
        content: String(body.content || body.description || "").trim(),
        referenceCode: String(body.referenceCode || body.id || "").trim(),
        accountNumber: String(body.accountNumber || "").trim(),
        gateway: String(body.gateway || body.bankName || "").trim()
      }
    ];
  }

  return [];
}

module.exports = {
  async handleBankWebhook(req, res) {
    try {
      const providedKey = readWebhookApiKey(req);
      const paramOrgId = String(req.params.organizerId || "").trim();
      let scopedOrganizerId = null;

      if (paramOrgId) {
        if (!mongoose.isValidObjectId(paramOrgId)) {
          return res.status(404).json({ success: false, error: "Đường dẫn Webhook Ban tổ chức không hợp lệ." });
        }
        const orgUser = await User.findOne({ _id: paramOrgId, role: "organizer" })
          .select("_id sepayApiKey organizationName name")
          .lean();
        if (!orgUser || !orgUser.sepayApiKey) {
          return res.status(503).json({
            success: false,
            error: "Ban tổ chức chưa bật hoặc chưa lưu API Key SePay trên hệ thống."
          });
        }
        if (!safeEqual(providedKey, orgUser.sepayApiKey)) {
          return res.status(401).json({
            success: false,
            error: "API Key xác thực Webhook SePay của Ban tổ chức không khớp."
          });
        }
        scopedOrganizerId = orgUser._id;
      } else {
        const globalKey = String(process.env.SEPAY_WEBHOOK_API_KEY || "").trim().replace(/^["']|["']$/g, "");
        if (globalKey && safeEqual(providedKey, globalKey)) {
          scopedOrganizerId = null;
        } else if (providedKey) {
          const matchedOrg = await User.findOne({ role: "organizer", sepayApiKey: providedKey })
            .select("_id sepayApiKey")
            .lean();
          if (matchedOrg && safeEqual(providedKey, matchedOrg.sepayApiKey)) {
            scopedOrganizerId = matchedOrg._id;
          } else {
            return res.status(401).json({
              success: false,
              error: "Khóa xác thực Webhook SePay không hợp lệ."
            });
          }
        } else {
          return res.status(401).json({
            success: false,
            error: "Thiếu API Key xác thực Webhook SePay."
          });
        }
      }

      const transactions = normalizeWebhookTransactions(req.body);
      const summary = {
        processed: 0,
        matched: 0,
        directCreated: 0,
        skipped: 0
      };

      for (const tx of transactions) {
        summary.processed += 1;
        if (!tx.isIncoming || tx.amount <= 0) {
          summary.skipped += 1;
          continue;
        }

        // Chống cộng trùng nếu SePay/Casso bắn lại cùng 1 mã giao dịch ngân hàng
        if (tx.referenceCode) {
          const duplicate = await Contribution.findOne({ bankTransactionId: tx.referenceCode }).select("_id").lean();
          if (duplicate) {
            summary.skipped += 1;
            continue;
          }
        }

        const paymentCode = extractPaymentCode(tx.content);
        if (paymentCode) {
          const contribFilter = { paymentCode, kind: "money" };
          if (scopedOrganizerId) contribFilter.organizer = scopedOrganizerId;
          const contrib = await Contribution.findOne(contribFilter).populate("campaign", "title");

          if (contrib && contrib.status !== "confirmed") {
            await confirmContributionRecord(contrib, {
              source: "webhook",
              bankTransactionId: tx.referenceCode || `SEPAY-${Date.now()}`,
              actualAmount: tx.amount,
              organizerNote: `Tự động xác nhận qua SePay${tx.gateway ? ` (${tx.gateway})` : ""}`
            });
            summary.matched += 1;
            continue;
          }
        }

        // Trường hợp người dùng quét trực tiếp mã QR mặc định của chiến dịch ("VCONNECT TIEP SUC XXXXXX")
        const suffix = extractCampaignSuffix(tx.content);
        if (suffix) {
          const campFilter = { status: "active" };
          if (scopedOrganizerId) campFilter.organizer = scopedOrganizerId;
          const activeCampaigns = await SupportCampaign.find(campFilter).lean();
          const matchedCamp = activeCampaigns.find(
            (c) => String(c._id).slice(-6).toUpperCase() === suffix
          );
          if (matchedCamp) {
            const now = new Date();
            const year = now.getFullYear();
            const codeHex = crypto.randomBytes(3).toString("hex").toUpperCase();
            await Contribution.create({
              campaign: matchedCamp._id,
              organizer: matchedCamp.organizer,
              donor: null,
              donorName: "Nhà hảo tâm (Chuyển khoản QR)",
              donorContact: tx.gateway || "",
              kind: "money",
              transactionCode: `VC-TX-${year}-${codeHex}`,
              paymentCode: `VCON${codeHex}`,
              bankTransactionId: tx.referenceCode || `SEPAY-${Date.now()}`,
              reconcileSource: "webhook",
              amount: tx.amount,
              bankName: matchedCamp.bankName || tx.gateway || "",
              bankCode: matchedCamp.bankCode || "",
              accountNumber: matchedCamp.accountNumber || tx.accountNumber || "",
              accountName: matchedCamp.accountName || "",
              deliveryMethod: "Chuyển khoản ngân hàng",
              note: tx.content.slice(0, 300),
              organizerNote: "Tự động ghi nhận trực tiếp qua Webhook ngân hàng",
              status: "confirmed",
              receiptCode: `VC-RCP-${year}-${codeHex}`,
              confirmedAt: now
            });
            await recalculateCampaignProgress(matchedCamp._id);
            if (matchedCamp.organizer) {
              await Notification.create({
                recipient: matchedCamp.organizer,
                type: "donation_auto_received",
                title: `Tự động ghi nhận ${tx.amount.toLocaleString("vi-VN")}đ · ${matchedCamp.title}`,
                message: `Hệ thống V-CONNECT vừa tự động ghi nhận khoản ủng hộ QR ${tx.amount.toLocaleString("vi-VN")}đ và cập nhật tiến độ chiến dịch.`
              }).catch(() => {});
            }
            summary.directCreated += 1;
            continue;
          }
        }

        summary.skipped += 1;
      }

      return res.status(200).json({
        success: true,
        ...summary
      });
    } catch (error) {
      console.error("[Webhook Bank Transfer] Error:", error);
      return res.status(500).json({
        success: false,
        error: "Lỗi xử lý Webhook ngân hàng."
      });
    }
  }
};
