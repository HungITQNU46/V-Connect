const VIETNAM_BANKS = [
  { bin: "970422", code: "MB", shortName: "MB Bank", name: "Ngân hàng TMCP Quân đội (MB Bank)" },
  { bin: "970436", code: "VCB", shortName: "Vietcombank", name: "Ngân hàng TMCP Ngoại thương Việt Nam (Vietcombank)" },
  { bin: "970418", code: "BIDV", shortName: "BIDV", name: "Ngân hàng TMCP Đầu tư và Phát triển Việt Nam (BIDV)" },
  { bin: "970415", code: "ICB", shortName: "VietinBank", name: "Ngân hàng TMCP Công thương Việt Nam (VietinBank)" },
  { bin: "970407", code: "TCB", shortName: "Techcombank", name: "Ngân hàng TMCP Kỹ thương Việt Nam (Techcombank)" },
  { bin: "970405", code: "VBA", shortName: "Agribank", name: "Ngân hàng Nông nghiệp và Phát triển Nông thôn (Agribank)" },
  { bin: "970416", code: "ACB", shortName: "ACB", name: "Ngân hàng TMCP Á Châu (ACB)" },
  { bin: "970432", code: "VPB", shortName: "VPBank", name: "Ngân hàng TMCP Việt Nam Thịnh Vượng (VPBank)" },
  { bin: "970423", code: "TPB", shortName: "TPBank", name: "Ngân hàng TMCP Tiên Phong (TPBank)" },
  { bin: "970403", code: "STB", shortName: "Sacombank", name: "Ngân hàng TMCP Sài Gòn Thương Tín (Sacombank)" },
  { bin: "970437", code: "HDB", shortName: "HDBank", name: "Ngân hàng TMCP Phát triển TP.HCM (HDBank)" },
  { bin: "970441", code: "VIB", shortName: "VIB", name: "Ngân hàng TMCP Quốc tế Việt Nam (VIB)" },
  { bin: "970443", code: "SHB", shortName: "SHB", name: "Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)" },
  { bin: "970448", code: "OCB", shortName: "OCB", name: "Ngân hàng TMCP Phương Đông (OCB)" },
  { bin: "970426", code: "MSB", shortName: "MSB", name: "Ngân hàng TMCP Hàng Hải Việt Nam (MSB)" },
  { bin: "970449", code: "LPB", shortName: "LPBank", name: "Ngân hàng TMCP Lộc Phát Việt Nam (LPBank)" },
  { bin: "970431", code: "EIB", shortName: "Eximbank", name: "Ngân hàng TMCP Xuất Nhập khẩu Việt Nam (Eximbank)" },
  { bin: "970428", code: "NAB", shortName: "Nam A Bank", name: "Ngân hàng TMCP Nam Á (Nam A Bank)" },
  { bin: "970440", code: "SEAB", shortName: "SeABank", name: "Ngân hàng TMCP Đông Nam Á (SeABank)" },
  { bin: "970425", code: "ABB", shortName: "ABBANK", name: "Ngân hàng TMCP An Bình (ABBANK)" },
  { bin: "970409", code: "BAB", shortName: "Bac A Bank", name: "Ngân hàng TMCP Bắc Á (Bac A Bank)" },
  { bin: "970412", code: "PVCB", shortName: "PVcomBank", name: "Ngân hàng TMCP Đại Chúng Việt Nam (PVcomBank)" },
  { bin: "970454", code: "VCCB", shortName: "BVBank", name: "Ngân hàng TMCP Bản Việt (BVBank)" },
  { bin: "970429", code: "SCB", shortName: "SCB", name: "Ngân hàng TMCP Sài Gòn (SCB)" },
  { bin: "970414", code: "OCEANBANK", shortName: "MBV (OceanBank)", name: "Ngân hàng TNHH MTV Việt Nam Hiện Đại (MBV)" },
  { bin: "970427", code: "VAB", shortName: "VietABank", name: "Ngân hàng TMCP Việt Á (VietABank)" },
  { bin: "970433", code: "VIETBANK", shortName: "VietBank", name: "Ngân hàng TMCP Việt Nam Thương Tín (VietBank)" },
  { bin: "970452", code: "KLB", shortName: "KienlongBank", name: "Ngân hàng TMCP Kiên Long (KienlongBank)" },
  { bin: "970438", code: "BVB", shortName: "BaoVietBank", name: "Ngân hàng TMCP Bảo Việt (BaoVietBank)" },
  { bin: "970430", code: "PGB", shortName: "PGBank", name: "Ngân hàng TMCP Thịnh vượng và Phát triển (PGBank)" },
  { bin: "970419", code: "NCB", shortName: "NCB", name: "Ngân hàng TMCP Quốc Dân (NCB)" },
  { bin: "970400", code: "SGICB", shortName: "SaigonBank", name: "Ngân hàng TMCP Sài Gòn Công Thương (SaigonBank)" },
  { bin: "970406", code: "DOB", shortName: "Vikki Bank (DongA)", name: "Ngân hàng Số Vikki (DongA Bank)" },
  { bin: "970424", code: "SHBVN", shortName: "Shinhan Bank", name: "Ngân hàng TNHH MTV Shinhan Việt Nam" },
  { bin: "970457", code: "WVN", shortName: "Woori Bank", name: "Ngân hàng TNHH MTV Woori Việt Nam" },
  { bin: "970458", code: "UOB", shortName: "UOB", name: "Ngân hàng United Overseas Bank (UOB)" },
  { bin: "970439", code: "PBVN", shortName: "Public Bank", name: "Ngân hàng TNHH MTV Public Việt Nam" },
  { bin: "970465", code: "CAKE", shortName: "Cake by VPBank", name: "Ngân hàng số Cake by VPBank" },
  { bin: "970467", code: "UBANK", shortName: "Ubank by VPBank", name: "Ngân hàng số Ubank by VPBank" },
  { bin: "970470", code: "TIMO", shortName: "Timo", name: "Ngân hàng số Timo by Ban Viet Bank" },
  { bin: "970460", code: "VTLMONEY", shortName: "Viettel Money", name: "Tổng công ty Dịch vụ số Viettel (Viettel Money)" },
  { bin: "971005", code: "VNPTMONEY", shortName: "VNPT Money", name: "Trung tâm dịch vụ tài chính số VNPT (VNPT Money)" }
];

function stripVietnamese(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D");
}

function normalizeTransferNote(text, maxLength = 50) {
  return stripVietnamese(text)
    .replace(/[^A-Za-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase()
    .slice(0, maxLength);
}

function sanitizeAccountNumber(value) {
  return String(value || "")
    .replace(/[\s.-]/g, "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 32);
}

function findBank(input) {
  const raw = String(input || "").trim();
  if (!raw) return null;
  const clean = stripVietnamese(raw).toLowerCase().replace(/[^a-z0-9]/g, "");

  return (
    VIETNAM_BANKS.find((b) => b.bin === raw) ||
    VIETNAM_BANKS.find((b) => b.code.toLowerCase() === clean) ||
    VIETNAM_BANKS.find((b) => stripVietnamese(b.shortName).toLowerCase().replace(/[^a-z0-9]/g, "") === clean) ||
    VIETNAM_BANKS.find((b) => {
      const s = stripVietnamese(b.shortName).toLowerCase().replace(/[^a-z0-9]/g, "");
      const n = stripVietnamese(b.name).toLowerCase().replace(/[^a-z0-9]/g, "");
      return (s.length >= 2 && clean.includes(s)) || (clean.length >= 3 && n.includes(clean));
    }) ||
    null
  );
}

function tlv(id, value) {
  const str = String(value);
  const len = String(str.length).padStart(2, "0");
  return `${id}${len}${str}`;
}

function crc16CcittFalse(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i += 1) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 0x8000) ? (((crc << 1) ^ 0x1021) & 0xffff) : ((crc << 1) & 0xffff);
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

function defaultTransferNote(campaignId) {
  const code = String(campaignId || "").slice(-6).toUpperCase() || "VCON";
  return `VCONNECT TIEP SUC ${code}`;
}

/**
 * Tạo chuỗi chuẩn EMVCo VietQR (NAPAS 247) có thể quét trực tiếp trên mọi ứng dụng ngân hàng Việt Nam.
 */
function buildVietQrPayload({ bankBin, bankName, accountNumber, amount, description }) {
  const bank = findBank(bankBin) || findBank(bankName);
  const bin = bank ? bank.bin : (/^\d{6}$/.test(String(bankBin || "").trim()) ? String(bankBin).trim() : "");
  const acct = sanitizeAccountNumber(accountNumber);

  if (!bin || !acct || acct.length < 4) {
    return null;
  }

  const parsedAmount = Number.parseInt(amount, 10);
  const hasAmount = Number.isInteger(parsedAmount) && parsedAmount >= 1000 && parsedAmount <= 999999999999;
  const note = normalizeTransferNote(description, 50);

  // Tag 38: Merchant Account Information (NAPAS 247 - QRIBFTTA chuyển tới số tài khoản)
  const beneficiary = tlv("00", bin) + tlv("01", acct);
  const merchantAccountInfo = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");

  let payload =
    tlv("00", "01") + // Payload Format Indicator
    tlv("01", hasAmount ? "12" : "11") + // 11 = Static QR, 12 = Dynamic QR with amount
    tlv("38", merchantAccountInfo) +
    tlv("53", "704") + // VND (ISO 4217)
    (hasAmount ? tlv("54", String(parsedAmount)) : "") +
    tlv("58", "VN");

  if (note) {
    payload += tlv("62", tlv("08", note));
  }

  payload += "6304";
  const crc = crc16CcittFalse(payload);
  return {
    payload: payload + crc,
    bank,
    bin,
    accountNumber: acct,
    amount: hasAmount ? parsedAmount : 0,
    note
  };
}

module.exports = {
  VIETNAM_BANKS,
  findBank,
  sanitizeAccountNumber,
  normalizeTransferNote,
  defaultTransferNote,
  crc16CcittFalse,
  buildVietQrPayload
};
