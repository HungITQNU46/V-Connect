const test = require("node:test");
const assert = require("node:assert/strict");
const { requireApiAuth, requireApiRole } = require("../src/middleware/apiAuthMiddleware");

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    }
  };
}

test("API auth middleware rejects anonymous requests with JSON 401", () => {
  const res = response();
  let continued = false;
  requireApiAuth({ user: null }, res, () => { continued = true; });
  assert.equal(res.statusCode, 401);
  assert.equal(continued, false);
  assert.equal(typeof res.body.error, "string");
});

test("API role middleware rejects other roles and allows the required role", () => {
  const middleware = requireApiRole("organizer");
  const forbidden = response();
  middleware({ user: { role: "volunteer" } }, forbidden, () => {});
  assert.equal(forbidden.statusCode, 403);

  const allowed = response();
  let continued = false;
  middleware({ user: { role: "organizer" } }, allowed, () => { continued = true; });
  assert.equal(continued, true);
});
