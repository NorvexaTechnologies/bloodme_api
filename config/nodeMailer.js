import nodemailer from "nodemailer";
import dotenv from "dotenv";

dotenv.config();

export const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || "smtp.hostinger.com",
  port: parseInt(process.env.EMAIL_PORT || "465"),
  secure: true, // true for port 465 (SSL)
  auth: {
    user: process.env.EMAIL_USER, // verify@bloodme.in
    pass: process.env.EMAIL_PASS,
  },
});
