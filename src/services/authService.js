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
      ...(role === "organizer" ? { organizationName, phone, organizationStatus: "unverified" } : {})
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
  },

  async createPasswordResetOtp(email) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select("name email isActive");
    if (!user) return { ok: false, reason: "NOT_FOUND" };
    if (user.isActive === false) return { ok: false, reason: "LOCKED" };

    const otp = String(crypto.randomInt(100000, 1000000));
    const resetOtpHash = crypto.createHash("sha256").update(`${normalizedEmail}:${otp}`).digest("hex");
    const resetOtpExpiresAt = new Date(Date.now() + 30 * 1000);

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetOtpHash,
          resetOtpExpiresAt,
          resetOtpAttempts: 0,
          resetTokenHash: "",
          resetTokenExpiresAt: null
        }
      }
    );
    return { ok: true, user, otp, expiresAt: resetOtpExpiresAt };
  },

  async verifyPasswordResetOtp({ email, otp }) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const cleanOtp = String(otp || "").trim();
    const user = await User.findOne({ email: normalizedEmail }).select(
      "email isActive resetOtpHash resetOtpExpiresAt resetOtpAttempts"
    );
    if (!user || !user.resetOtpHash || !user.resetOtpExpiresAt) {
      return { ok: false, reason: "NO_OTP" };
    }
    if (user.isActive === false) return { ok: false, reason: "LOCKED" };
    if (new Date(user.resetOtpExpiresAt).getTime() < Date.now()) {
      return { ok: false, reason: "EXPIRED" };
    }
    if ((user.resetOtpAttempts || 0) >= 5) {
      return { ok: false, reason: "TOO_MANY_ATTEMPTS" };
    }

    const expectedHex = user.resetOtpHash;
    const providedHex = crypto.createHash("sha256").update(`${normalizedEmail}:${cleanOtp}`).digest("hex");
    const a = Buffer.from(expectedHex, "hex");
    const b = Buffer.from(providedHex, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      await User.updateOne({ _id: user._id }, { $inc: { resetOtpAttempts: 1 } });
      return { ok: false, reason: "INVALID_OTP", expiresAt: user.resetOtpExpiresAt };
    }

    const resetToken = crypto.randomBytes(24).toString("hex");
    const resetTokenHash = crypto.createHash("sha256").update(`${normalizedEmail}:${resetToken}`).digest("hex");
    const resetTokenExpiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetOtpHash: "",
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
          resetTokenHash,
          resetTokenExpiresAt
        }
      }
    );
    return { ok: true, resetToken };
  },

  async resetPasswordWithToken({ email, resetToken, newPassword }) {
    const normalizedEmail = String(email || "").trim().toLowerCase();
    const cleanToken = String(resetToken || "").trim();
    if (!cleanToken) return { ok: false, reason: "INVALID_TOKEN" };

    const user = await User.findOne({ email: normalizedEmail }).select(
      "email isActive resetTokenHash resetTokenExpiresAt"
    );
    if (!user || !user.resetTokenHash || !user.resetTokenExpiresAt) {
      return { ok: false, reason: "INVALID_TOKEN" };
    }
    if (user.isActive === false) return { ok: false, reason: "LOCKED" };
    if (new Date(user.resetTokenExpiresAt).getTime() < Date.now()) {
      return { ok: false, reason: "TOKEN_EXPIRED" };
    }

    const expectedHex = user.resetTokenHash;
    const providedHex = crypto.createHash("sha256").update(`${normalizedEmail}:${cleanToken}`).digest("hex");
    const a = Buffer.from(expectedHex, "hex");
    const b = Buffer.from(providedHex, "hex");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { ok: false, reason: "INVALID_TOKEN" };
    }

    const passwordHash = await hashPassword(newPassword);
    const passwordChangedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash,
          passwordChangedAt,
          resetOtpHash: "",
          resetOtpExpiresAt: null,
          resetOtpAttempts: 0,
          resetTokenHash: "",
          resetTokenExpiresAt: null
        }
      }
    );
    return { ok: true };
  }
};
