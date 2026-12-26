/* eslint-disable @typescript-eslint/no-explicit-any */
import nodemailer from "nodemailer";
import { envVars } from "../config/env";
import AppError from "../errorHelpers/appError";
import status from "http-status";
import path from "path";
import fs from "fs";
import ejs from "ejs";

const HEALORA_SENDER_NAME = "Healora";
const HEALORA_LOGO_CID = "healora-logo";
const HEALORA_LOGO_PATH = path.resolve(process.cwd(), "src/assets/healora-logo.png");

const formatFromAddress = (rawFrom: string): string => {
    const trimmed = rawFrom.trim();
    if (trimmed.includes("<") && trimmed.includes(">")) {
        return trimmed;
    }
    return `${HEALORA_SENDER_NAME} <${trimmed}>`;
};

const transporter = nodemailer.createTransport({
    host: envVars.EMAIL_SENDER.SMTP_HOST,
    secure: true,
    auth: {
        user: envVars.EMAIL_SENDER.SMTP_USER,
        pass: envVars.EMAIL_SENDER.SMTP_PASS,
    },
    port: Number(envVars.EMAIL_SENDER.SMTP_PORT),
});

interface sendEmailOptions {
    to: string;
    subject: string;
    templateName: string;
    templateData: Record<string, any>;
    attachments?: {
        filename: string;
        content: Buffer | string;
        contentType: string;
    }[];
}

export const sendEmail = async ({ subject, templateData, templateName, to, attachments }: sendEmailOptions) => {
    try {
        const templatePath = path.resolve(process.cwd(), `src/templates/${templateName}.ejs`);
        const hasLogo = fs.existsSync(HEALORA_LOGO_PATH);

        const html = await ejs.renderFile(templatePath, {
            frontendUrl: envVars.FRONTEND_URL,
            currentYear: new Date().getFullYear(),
            logoCid: hasLogo ? `cid:${HEALORA_LOGO_CID}` : "",
            ...templateData,
        });

        const emailAttachments: NonNullable<Parameters<typeof transporter.sendMail>[0]["attachments"]> = [];

        if (hasLogo) {
            emailAttachments.push({
                filename: "healora-logo.png",
                path: HEALORA_LOGO_PATH,
                cid: HEALORA_LOGO_CID,
                contentDisposition: "inline",
            });
        }

        if (attachments?.length) {
            for (const attachment of attachments) {
                emailAttachments.push({
                    filename: attachment.filename,
                    content: attachment.content,
                    contentType: attachment.contentType,
                });
            }
        }

        const info = await transporter.sendMail({
            from: formatFromAddress(envVars.EMAIL_SENDER.SMTP_FROM),
            to,
            subject,
            html,
            attachments: emailAttachments,
        });

        console.log(`email sent to ${to}: ${info.messageId}`);
    } catch (error) {
        console.log("email sending error", error);

        throw new AppError(status.INTERNAL_SERVER_ERROR, "failed to send email");
    }
};
