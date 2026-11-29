
import nodemailer from "nodemailer";
import { getMailEnv } from "@/lib/env";

export async function sendPasswordResetEmail(
  email: string,
  token: string
) {
  const env = getMailEnv();

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    requireTLS: env.SMTP_PORT !== 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });

  const resetUrl = new URL("/reset-password", env.APP_URL);
  resetUrl.searchParams.set("token", token);

  await transporter.sendMail({
    from: env.SMTP_FROM,
    to: email,
    subject: "Reset your ANSYNC password",
    text: `Reset your ANSYNC password using this link: ${resetUrl.toString()}. This link expires in 15 minutes. If you did not request a password reset, ignore this email.`,
    html: `
      <div style="background:#F8FAFC;padding:32px;font-family:Arial,sans-serif;">
        <div style="max-width:500px;margin:auto;background:white;padding:32px;border-radius:20px;">
          <h1 style="color:#5145CD;">ANSYNC.</h1>

          <h2 style="color:#172033;">
            Reset your password
          </h2>

          <p style="color:#64748B;line-height:1.6;">
            We received a request to reset your ANSYNC
            account password.
          </p>

          <a href="${resetUrl.toString()}"
             style="display:block;background:#5145CD;color:white;padding:16px;text-align:center;border-radius:12px;text-decoration:none;font-weight:bold;">
            Reset Password
          </a>

          <p style="color:#64748B;font-size:14px;">
            This link will expire in 15 minutes.
          </p>

          <p style="color:#64748B;font-size:14px;">
            If you did not request a password reset,
            you can safely ignore this email.
          </p>

          <hr style="border:0;border-top:1px solid #E2E8F0;">

          <p style="color:#94A3B8;font-size:12px;">
            ANSYNC — Multi-Tenant Booking Platform
          </p>
        </div>
      </div>
    `,
  });
}