const crypto = require("crypto");
const Contribution = require("../models/Contribution");
const Notification = require("../models/Notification");
const SupportCampaign = require("../models/SupportCampaign");
const { recordAudit } = require("./auditLogger");

function extractPaymentCode(text) {
  const normalized = String(text || "").toUpperCase();
  // Mã giao dịch sinh bởi hệ thống luôn có dạng VCON + 6 ký tự hex (VD: VCONCC0BC5)
  const hexMatch = normalized.match(/(VCON[0-9A-F]{6})/);
  if (hexMatch) return hexMatch[1];
  const wordMatch = normalized.match(/\b(VCON(?!NECT)[A-Z0-9]{6})\b/);
  return wordMatch ? wordMatch[1] : "";
}

function extractCampaignSuffix(text) {
  const normalized = String(text || "").toUpperCase();
  const match = normalized.match(/VCONNECT\s+TIEP\s+SUC\s+([A-F0-9]{6})\b/);
  return match ? match[1] : "";
}

async function recalculateCampaignProgress(campaignId) {
  const campaign = await SupportCampaign.findById(campaignId);
  if (!campaign) return null;

  const confirmed = await Contribution.find({ campaign: campaignId, status: "confirmed" }).lean();
  const raisedMoney = confirmed
    .filter((c) => c.kind === "money")
    .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);

  campaign.raisedAmount = raisedMoney;

  if (Array.isArray(campaign.neededItems) && campaign.neededItems.length) {
    const itemTotals = new Map();
    confirmed
      .filter((c) => c.kind === "items")
      .forEach((c) => {
        if (Array.isArray(c.itemsList) && c.itemsList.length) {
          c.itemsList.forEach((it) => {
            const key = String(it.name || "").trim().toLowerCase();
            if (!key) return;
            itemTotals.set(key, (itemTotals.get(key) || 0) + (Number(it.quantity) || 0));
          });
        } else {
          const key = String(c.itemName || "").trim().toLowerCase();
          if (!key) return;
          itemTotals.set(key, (itemTotals.get(key) || 0) + (Number(c.itemQuantity) || 0));
        }
      });

    campaign.neededItems.forEach((item) => {
      const targetKey = String(item.name || "").trim().toLowerCase();
      let matchedQty = itemTotals.get(targetKey) || 0;
      if (!matchedQty) {
        itemTotals.forEach((qty, key) => {
          if (key.includes(targetKey) || targetKey.includes(key)) {
            matchedQty += qty;
          }
        });
      }
      item.receivedQty = matchedQty;
    });
  }

  await campaign.save();
  return campaign;
}

async function confirmContributionRecord(contribution, options = {}) {
  const {
    source = "manual",
    bankTransactionId = "",
    actualAmount = 0,
    actor = null,
    organizerNote = "",
    skipRecalculate = false
  } = options;

  if (!contribution || contribution.status === "confirmed") {
    return { confirmed: false, alreadyConfirmed: true, contribution };
  }

  const now = new Date();
  contribution.status = "confirmed";
  contribution.deliveryStatus = "received";
  contribution.reconcileSource = ["manual", "webhook", "vnpay", "payos", "statement", "bulk"].includes(source)
    ? source
    : "manual";
  contribution.confirmedAt = now;

  if (bankTransactionId) {
    contribution.bankTransactionId = String(bankTransactionId).trim().slice(0, 120);
  }
  if (contribution.kind === "money" && Number(actualAmount) >= 1000) {
    contribution.amount = Math.round(Number(actualAmount));
  }
  if (organizerNote) {
    contribution.organizerNote = String(organizerNote).trim().slice(0, 300);
  }
  if (!contribution.receiptCode) {
    const year = now.getFullYear();
    contribution.receiptCode = `VC-RCP-${year}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
  }

  await contribution.save();

  const campaignId = contribution.campaign?._id || contribution.campaign;
  if (!skipRecalculate && campaignId) {
    await recalculateCampaignProgress(campaignId);
  }

  const campaignTitle =
    (contribution.campaign && typeof contribution.campaign === "object" && contribution.campaign.title) ||
    "Chiến dịch Tiếp sức";

  if (contribution.donor) {
    const detail =
      contribution.kind === "money"
        ? `${(contribution.amount || 0).toLocaleString("vi-VN")}đ`
        : `${contribution.itemQuantity} ${contribution.itemUnit || "phần"} ${contribution.itemName}`;
    const sourceText =
      source === "vnpay"
        ? "Cổng thanh toán VNPay đã tự động xác nhận giao dịch quyên góp"
        : source === "payos"
          ? "Cổng thanh toán PayOS đã tự động xác nhận giao dịch quyên góp"
          : source === "webhook"
            ? "Hệ thống đã tự động ghi nhận chuyển khoản ngân hàng"
            : source === "statement"
              ? "Ban tổ chức đã đối soát tự động từ sao kê ngân hàng"
              : "Ban tổ chức đã xác nhận khoản tiếp sức";

    await Notification.create({
      recipient: contribution.donor,
      sender: actor?._id || contribution.organizer || null,
      type: "donation_confirmed",
      title: `Đã xác nhận đóng góp · ${campaignTitle}`,
      message: `${sourceText} (${detail}). Mã biên nhận: ${contribution.receiptCode}. Bạn có thể xem chi tiết và tải biên nhận trong mục Lịch sử quyên góp.`
    }).catch(() => {});
  }

  if (["webhook", "vnpay", "payos"].includes(source) && contribution.organizer) {
    const amountText = `${(contribution.amount || 0).toLocaleString("vi-VN")}đ`;
    const payRef = contribution.paymentCode || contribution.transactionCode || "";
    const channelLabel = source === "vnpay" ? "Cổng VNPay" : source === "payos" ? "Cổng PayOS" : "Hệ thống tự động";
    await Notification.create({
      recipient: contribution.organizer,
      sender: contribution.donor || null,
      type: "donation_auto_received",
      title: `${channelLabel} tự động ghi nhận ${amountText} · ${campaignTitle}`,
      message: `${channelLabel} vừa tự động xác nhận khoản ủng hộ ${amountText} từ ${contribution.donorName}${payRef ? ` (mã ${payRef})` : ""} và cộng trực tiếp vào tiến độ chiến dịch.`
    }).catch(() => {});
  }

  if (actor) {
    await recordAudit({
      actor,
      action:
        source === "webhook"
          ? "webhook_donation_confirmed"
          : source === "statement"
            ? "statement_donation_confirmed"
            : source === "bulk"
              ? "bulk_donation_confirmed"
              : "organizer_donation_confirmed",
      targetType: "contribution",
      targetId: contribution._id,
      targetLabel: contribution.paymentCode || contribution.transactionCode || contribution.donorName,
      details: `Xác nhận (${source}) · ${contribution.kind === "money" ? `${contribution.amount}đ` : contribution.itemName}`
    });
  }

  return { confirmed: true, alreadyConfirmed: false, contribution };
}

function parseCsvLine(line, delimiter = ",") {
  const cells = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function parseVndAmount(raw) {
  const str = String(raw || "").trim();
  if (!str) return 0;
  // Remove currency suffixes and spaces
  let cleaned = str.replace(/vnd|vnđ|đ|₫|\s/gi, "");
  // Handle decimal .00 or ,00 at end
  cleaned = cleaned.replace(/[.,]00$/, "");
  // Keep digits and optional minus sign
  const negative = cleaned.startsWith("-");
  const digits = cleaned.replace(/[^0-9]/g, "");
  if (!digits) return 0;
  const num = Number.parseInt(digits, 10);
  if (!Number.isFinite(num) || negative) return 0;
  return num;
}

/**
 * Đọc file sao kê ngân hàng CSV (VCB, MB, BIDV, Techcombank, ACB, mẫu V-CONNECT...).
 * Tự động tìm mã VCONxxxxxx và số tiền ghi có trong mỗi dòng.
 */
function parseStatementCsv(csvText) {
  const cleanText = String(csvText || "").replace(/^\uFEFF/, "");
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ";" : ",";

  const headerCells = parseCsvLine(firstLine, delimiter).map((h) => h.toLowerCase());
  const looksLikeHeader = headerCells.some((h) =>
    /(nội dung|noi dung|mô tả|mo ta|content|description|số tiền|so tien|amount|credit|ghi có|ghi co|mã|code|ref)/i.test(h)
  );

  let contentIdx = -1;
  let amountIdx = -1;
  let refIdx = -1;

  if (looksLikeHeader) {
    headerCells.forEach((h, idx) => {
      if (contentIdx === -1 && /(nội dung|noi dung|mô tả|mo ta|content|description|diễn giải|dien giai|memo)/i.test(h)) {
        contentIdx = idx;
      }
      if (amountIdx === -1 && /(ghi có|ghi co|credit|số tiền|so tien|amount|tiền vào|tien vao)/i.test(h)) {
        amountIdx = idx;
      }
      if (refIdx === -1 && /(mã gd|ma gd|reference|ref|tid|số bút toán|transaction)/i.test(h)) {
        refIdx = idx;
      }
    });
  }

  const startRow = looksLikeHeader ? 1 : 0;
  const transactions = [];

  for (let i = startRow; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i], delimiter);
    if (!cells.length) continue;

    const fullRowText = cells.join(" ");
    const contentText = contentIdx >= 0 && cells[contentIdx] ? cells[contentIdx] : fullRowText;
    const paymentCode = extractPaymentCode(contentText) || extractPaymentCode(fullRowText);

    let amount = 0;
    if (amountIdx >= 0 && cells[amountIdx]) {
      amount = parseVndAmount(cells[amountIdx]);
    }
    if (!amount) {
      // Fallback: find the largest plausible VND number (>= 1000 and <= 1e12) across numeric cells
      for (const cell of cells) {
        if (/vcon[a-z0-9]{6}/i.test(cell)) continue;
        if (/^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}/.test(cell)) continue;
        const parsed = parseVndAmount(cell);
        if (parsed >= 1000 && parsed <= 1000000000000) {
          amount = parsed;
          break;
        }
      }
    }

    const referenceCode = refIdx >= 0 && cells[refIdx] ? cells[refIdx] : `CSV-ROW-${i + 1}`;
    if (paymentCode && amount > 0) {
      transactions.push({
        rowNumber: i + 1,
        paymentCode,
        amount,
        content: contentText.slice(0, 260),
        referenceCode
      });
    }
  }

  return transactions;
}

module.exports = {
  extractPaymentCode,
  extractCampaignSuffix,
  recalculateCampaignProgress,
  confirmContributionRecord,
  parseStatementCsv
};
