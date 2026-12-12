/* eslint-disable @typescript-eslint/no-explicit-any */
import ejs from "ejs";
import status from "http-status";
import nodemailer from "nodemailer";
import path from "path";
import AppError from "../errorHelper/AppError";
import config from "../config/env";
import { brand, BRAND_INLINE_IMAGES } from "../config/brand";

const transporter = nodemailer.createTransport({
  host: config.emailSender.smtp_host,
  secure: true,
  auth: {
    user: config.emailSender.email,
    pass: config.emailSender.app_pass,
  },
  port: Number(config.emailSender.smtp_port),
});

interface SendEmailOptions {
  to: string;
  subject: string;
  templateName: string;
  templateData: Record<string, any>;
  replyTo?: string;
  attachments?: {
    filename: string;
    content: Buffer | string;
    contentType: string;
  }[];
}

export const sendEmail = async ({
  subject,
  templateData,
  templateName,
  to,
  replyTo,
  attachments,
}: SendEmailOptions) => {
  try {
    const templatePath = path.resolve(
      process.cwd(),
      `src/app/templates/${templateName}.ejs`,
    );

    // Every template gets the brand (logo, colours, contact, socials) and the
    // official company name, so the shared layout looks identical everywhere.
    const html = await ejs.renderFile(templatePath, {
      ...templateData,
      brand,
      appName: brand.name,
    });

    const info = await transporter.sendMail({
      from: config.emailSender.smtp_from,
      to: to,
      replyTo: replyTo,
      subject: subject,
      html: html,
      attachments: [
        // Brand images (logo, social icons) travel inside the email and are
        // referenced from the HTML as cid:… — only those the HTML uses.
        ...BRAND_INLINE_IMAGES.filter(({ cid }) =>
          html.includes(`cid:${cid}`),
        ).map(({ cid, filename }) => ({
          filename,
          path: path.resolve(
            process.cwd(),
            `src/app/templates/assets/${filename}`,
          ),
          cid,
          contentDisposition: "inline" as const,
        })),
        ...(attachments ?? []).map((attachment) => ({
          filename: attachment.filename,
          content: attachment.content,
          contentType: attachment.contentType,
        })),
      ],
    });

    console.log(`Email sent to ${to} : ${info.messageId}`);
  } catch (error: any) {
    // console.error so the root cause (ENOENT, SMTP auth, …) shows up at
    // ERROR level in Vercel logs instead of being hidden as an info line.
    console.error("Email Sending Error", error);
    throw new AppError(status.INTERNAL_SERVER_ERROR, "Failed to send email");
  }
};
