const crypto = require("crypto");
const { promisify } = require("util");
const User = require("../models/User");

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 64;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt$${salt}$${hash.toString("hex")}`;
}

async function verifyPassword(password, passwordHash) {
  const [algorithm, salt, expectedHex] = String(passwordHash).split("$");
  if (
    algorithm !== "scrypt" ||
    !salt ||
    !expectedHex ||
    !new RegExp(`^[a-f0-9]{${KEY_LENGTH * 2}}$`, "i").test(expectedHex)
  ) {
    return false;
  }
  const expected = Buffer.from(expectedHex, "hex");
  const actual = await scrypt(password, salt, KEY_LENGTH);
  return crypto.timingSafeEqual(expected, actual);
}

module.exports = {
  async register({ name, email, password, role, organizationName, phone }) {
    const passwordHash = await hashPassword(password);
    return User.create({
      name,
      email: email.toLowerCase(),
      passwordHash,
      role,
      ...(role === "organizer" ? { organizationName, phone, organizationStatus: "pending" } : {})
    });
  },

  async login(email, password) {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
    return user;
  },

  async changePassword(userId, currentPassword, newPassword) {
    const user = await User.findById(userId).select("passwordHash");
    if (!user) return { ok: false, reason: "NOT_FOUND" };
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      return { ok: false, reason: "INVALID_CURRENT" };
    }
    const passwordHash = await hashPassword(newPassword);
    const passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    await User.updateOne({ _id: userId }, { $set: { passwordHash, passwordChangedAt } });
    return { ok: true, passwordChangedAt };
  }
};
