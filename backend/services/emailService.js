const nodemailer = require('nodemailer');

let customTransporter = null;

/**
 * Allow injecting a custom Nodemailer transporter (used in automated tests).
 */
function setTransporter(transporter) {
  customTransporter = transporter;
}

function isEmailConfigured() {
  return Boolean(customTransporter || (process.env.EMAIL_USER && process.env.EMAIL_PASSWORD));
}

function createTransporter() {
  if (customTransporter) {
    return customTransporter;
  }

  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASSWORD) {
    const err = new Error('Email service is not configured. Set EMAIL_USER and EMAIL_PASSWORD in backend/.env.');
    err.code = 'EMAIL_NOT_CONFIGURED';
    throw err;
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    auth: {
      user: process.env.EMAIL_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });
}

function getFromAddress() {
  return process.env.EMAIL_FROM || `InterviewVerse AI <${process.env.EMAIL_USER || 'noreply@interviewverse.ai'}>`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;',
  }[character]));
}

/**
 * Send 6-digit email verification OTP.
 */
async function sendOtpEmail({ to, name, otp }) {
  const transporter = createTransporter();
  const safeName = name || 'Candidate';
  const safeNameHtml = escapeHtml(safeName);

  return transporter.sendMail({
    from: getFromAddress(),
    to,
    subject: 'InterviewVerse AI — Verify Your Email Address',
    text: `Hello ${safeName},\n\nYour 6-digit verification code is: ${otp}\n\nThis code expires in 5 minutes. If you did not create an account, please ignore this email.\n\n— InterviewVerse AI`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
        <h2 style="color: #192957;">Verify your InterviewVerse AI account</h2>
        <p>Hello ${safeNameHtml},</p>
        <p>Use the 6-digit verification code below to activate your account:</p>
        <div style="margin: 24px 0; padding: 16px; background: #f1f5f9; border-radius: 8px; text-align: center; font-size: 28px; font-weight: 700; letter-spacing: 6px; color: #192957;">
          ${otp}
        </div>
        <p>This code expires in <strong>5 minutes</strong>. Do not share this code with anyone.</p>
      </div>
    `,
  });
}

/**
 * Send password reset link email.
 */
async function sendPasswordResetEmail({ to, name, resetUrl }) {
  const transporter = createTransporter();
  const safeName = name || 'Candidate';
  const safeNameHtml = escapeHtml(safeName);
  const safeResetUrl = escapeHtml(resetUrl);

  return transporter.sendMail({
    from: getFromAddress(),
    to,
    subject: 'InterviewVerse AI — Password Reset Request',
    text: `Hello ${safeName},\n\nWe received a request to reset your password. Open the link below to set a new password (valid for 15 minutes):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.\n\n— InterviewVerse AI`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; color: #1e293b;">
        <h2 style="color: #192957;">Reset your InterviewVerse AI password</h2>
        <p>Hello ${safeNameHtml},</p>
        <p>Click the button below to choose a new password. This link expires in <strong>15 minutes</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${safeResetUrl}" style="background: #387cf6; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">
            Reset Password
          </a>
        </p>
        <p style="font-size: 13px; color: #64748b;">Or copy and paste this URL into your browser:<br />${safeResetUrl}</p>
      </div>
    `,
  });
}

module.exports = {
  setTransporter,
  isEmailConfigured,
  sendOtpEmail,
  sendPasswordResetEmail,
};
