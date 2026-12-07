import { transporter } from "../config/nodeMailer.js";

export const sendOtpMail = async (email, otp) => {
  try {
    const mailOptions = {
      from: `"BloodMe" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: "Your OTP for BloodMe Verification",
      html: `
        <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:28px;border:1px solid #f5c6c6;border-radius:12px;background:#fff;">
          <div style="text-align:center;margin-bottom:20px;">
            <span style="font-size:28px;font-weight:bold;color:#b71c1c;">BloodMe</span>
          </div>
          <h2 style="color:#212121;font-size:20px;margin-bottom:8px;">Email Verification</h2>
          <p style="color:#555;font-size:15px;margin-bottom:20px;">Use the OTP below to verify your email address. It is valid for <strong>10 minutes</strong>.</p>
          <div style="text-align:center;background:#ffebee;border-radius:10px;padding:20px 0;margin-bottom:20px;">
            <span style="font-size:38px;font-weight:bold;letter-spacing:10px;color:#b71c1c;">${otp}</span>
          </div>
          <p style="color:#888;font-size:13px;">If you did not request this, please ignore this email.</p>
          <hr style="border:none;border-top:1px solid #eee;margin:20px 0;" />
          <p style="color:#aaa;font-size:12px;text-align:center;">BloodMe — Saving lives together &bull; verify@bloodme.in</p>
        </div>
      `,
    };

    await transporter.sendMail(mailOptions);
    console.log("✅ OTP email sent to:", email);
  } catch (error) {
    console.error("OTP email error:", error);
    throw error;
  }
};
