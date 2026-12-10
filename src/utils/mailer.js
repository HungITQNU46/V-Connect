function cleanEnv(value) {
  return String(value || "").trim().replace(/^["']|["']$/g, "").trim();
}

async function sendPasswordResetOtp({ to, name, otp }) {
  const apiKey = cleanEnv(process.env.RESEND_API_KEY);
  const from = cleanEnv(process.env.MAIL_FROM) || "V-CONNECT <no-reply@v-connect.io.vn>";

  if (!apiKey || typeof fetch !== "function") {
    return { delivered: false, configured: false, provider: "none" };
  }

  try {
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #d9ebe2;border-radius:16px;background:#ffffff;color:#14281f;">
        <h2 style="margin:0 0 8px;color:#059669;">V-CONNECT · Khôi phục mật khẩu</h2>
        <p style="margin:0 0 14px;font-size:14px;line-height:1.6;">Xin chào <strong>${String(name || "bạn")}</strong>,</p>
        <p style="margin:0 0 16px;font-size:14px;line-height:1.6;">Bạn vừa yêu cầu đặt lại mật khẩu tài khoản V-CONNECT. Vui lòng nhập mã xác nhận 6 chữ số sau (có hiệu lực trong <strong>30 giây</strong>):</p>
        <div style="text-align:center;margin:18px 0;padding:16px;border-radius:12px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:30px;font-weight:800;letter-spacing:8px;color:#047857;">
          ${otp}
        </div>
        <p style="margin:14px 0 0;font-size:12px;color:#64748b;">Nếu bạn không thực hiện yêu cầu này, vui lòng bỏ qua email này.</p>
      </div>
    `;

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [to],
        subject: `[V-CONNECT] Mã xác nhận đặt lại mật khẩu: ${otp}`,
        html
      })
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.error(`[Mailer] Resend API error ${res.status}:`, detail);
      return { delivered: false, configured: true, provider: "resend", status: res.status, detail };
    }
    return { delivered: true, configured: true, provider: "resend" };
  } catch (err) {
    console.error("[Mailer] Resend request exception:", err && err.message ? err.message : err);
    return { delivered: false, configured: true, provider: "resend", detail: err && err.message };
  }
}

module.exports = { sendPasswordResetOtp };
