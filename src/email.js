import nodemailer from "nodemailer";
import { config } from "./config.js";

let _transporter = null;

function getTransporter() {
  if (!_transporter) {
    _transporter = nodemailer.createTransport({
      host: config.smtpHost,
      port: config.smtpPort,
      secure: config.smtpPort === 465,
      auth: { user: config.smtpUser, pass: config.smtpPass },
    });
  }
  return _transporter;
}

export async function sendAlert(subject, htmlBody) {
  if (!config.smtpHost || !config.alertEmail) {
    console.warn("[email] SMTP not configured, skipping alert");
    return;
  }
  try {
    await getTransporter().sendMail({
      from: config.smtpFrom,
      to: config.alertEmail,
      subject,
      html: htmlBody,
    });
    console.log(`[email] Alert sent: ${subject}`);
  } catch (err) {
    console.error(`[email] Failed to send alert: ${err.message}`);
  }
}
