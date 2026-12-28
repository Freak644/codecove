import nodemailer from "nodemailer";
import { renderTemplate } from "./tamplateHandler.js";

function gmail(user, pass) {
  const transport = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    auth: { user, pass },
  });
  return { user, transport };
}

const standard = gmail(process.env.mail_user, process.env.mail_pass);
const reserved = process.env.otp_mail_user && process.env.otp_mail_pass
  ? gmail(process.env.otp_mail_user, process.env.otp_mail_pass) : standard;

async function sendTheMail(to, subject, templateName, templateData = {}, urgent = false) {
  const { user, transport } = urgent ? reserved : standard;
  const html = await renderTemplate(templateName, templateData);
  const result = await transport.sendMail({
    from: { name: "EchoNexy", address: user },
    to, subject, html,
  });
  if (!result.accepted?.length || result.rejected?.length) throw new Error("Mail rejected");
}

export { sendTheMail };
