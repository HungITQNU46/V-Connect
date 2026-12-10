const HttpError = require("./httpError");

function requireObject(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "Nội dung yêu cầu không hợp lệ.");
  }
}

function requiredText(value, field, maxLength) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} không hợp lệ.`);
  }
  return value.trim();
}

function optionalText(value, field, maxLength) {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length > maxLength) {
    throw new HttpError(400, `${field} không hợp lệ.`);
  }
  return value.trim();
}

function stringArray(value, field, maxItems = 30, maxLength = 80) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new HttpError(400, `${field} phải là danh sách hợp lệ.`);
  }
  const items = value.map((item) => requiredText(item, field, maxLength));
  return [...new Set(items)];
}

function dateValue(value, field, optional = false) {
  if (value === undefined && optional) return undefined;
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new HttpError(400, `${field} không hợp lệ.`);
  }
  return date;
}

function positiveNumber(value, field, max, minimum = 1) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > max) {
    throw new HttpError(400, `${field} không hợp lệ.`);
  }
  return number;
}

function positiveInteger(value, field, max, minimum = 1) {
  const number = positiveNumber(value, field, max, minimum);
  if (!Number.isInteger(number)) throw new HttpError(400, `${field} phải là số nguyên.`);
  return number;
}

function safeDocumentUrl(value) {
  if (value === undefined || value === "") return undefined;
  const text = requiredText(value, "Đường dẫn tài liệu", 1000);
  let url;
  try {
    url = new URL(text);
  } catch {
    throw new HttpError(400, "Đường dẫn tài liệu phải là URL http hoặc https.");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new HttpError(400, "Đường dẫn tài liệu phải là URL http hoặc https.");
  }
  return url.toString();
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

module.exports = {
  requireObject,
  requiredText,
  optionalText,
  stringArray,
  dateValue,
  positiveNumber,
  positiveInteger,
  safeDocumentUrl,
  escapeHtml
};
