const test = require("node:test");
const assert = require("node:assert/strict");
const {
  requiredText,
  stringArray,
  positiveNumber,
  positiveInteger,
  safeDocumentUrl
} = require("../src/utils/volunteerValidation");

test("stringArray trims and deduplicates entries while enforcing its limit", () => {
  assert.deepEqual(stringArray(["  Sơ cứu ", "Sơ cứu", "Hậu cần"], "skills"), ["Sơ cứu", "Hậu cần"]);
  assert.throws(() => stringArray("Sơ cứu", "skills"), { status: 400 });
});

test("requiredText rejects empty and oversized input", () => {
  assert.throws(() => requiredText("  ", "title", 20), { status: 400 });
  assert.throws(() => requiredText("too long", "title", 3), { status: 400 });
});

test("document links accept http(s) only", () => {
  assert.equal(safeDocumentUrl("https://example.org/statement.pdf"), "https://example.org/statement.pdf");
  assert.throws(() => safeDocumentUrl("javascript:alert(1)"), { status: 400 });
});

test("positiveNumber enforces the configured lower and upper bounds", () => {
  assert.equal(positiveNumber("10000", "amount", 100000, 10000), 10000);
  assert.throws(() => positiveNumber(9999, "amount", 100000, 10000), { status: 400 });
  assert.throws(() => positiveNumber(Infinity, "amount", 100000), { status: 400 });
});

test("positiveInteger rejects fractional amounts", () => {
  assert.equal(positiveInteger("10000", "amount", 100000, 10000), 10000);
  assert.throws(() => positiveInteger(10000.5, "amount", 100000), { status: 400 });
});
