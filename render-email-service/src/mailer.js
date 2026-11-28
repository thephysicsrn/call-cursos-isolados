import nodemailer from 'nodemailer';
import { buildPaymentConfirmationEmail } from './emailTemplate.js';

export function createSmtpTransporter(env = process.env) {
  const host = env.SMTP_HOST;
  const user = env.SMTP_USER;
  const pass = env.SMTP_PASS;

  if (!host || !user || !pass) {
    throw new Error('Credenciais SMTP não configuradas (SMTP_HOST, SMTP_USER, SMTP_PASS).');
  }

  const port = Number.parseInt(String(env.SMTP_PORT || '465'), 10);
  const secure =
    env.SMTP_SECURE !== undefined ? String(env.SMTP_SECURE).toLowerCase() === 'true' : port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

export function createMailer({
  transporter,
  from = process.env.MAIL_FROM || process.env.SMTP_USER || 'CaLL Online <secretaria@callnatal.com.br>',
  adminEmail = process.env.NOTIFY_ADMIN_EMAIL || '',
  supportWhatsappUrl = process.env.SUPPORT_WHATSAPP_URL || 'https://wa.me/5584981090299',
} = {}) {
  return {
    async sendPaymentConfirmation(payload) {
      if (!payload?.studentEmail) {
        throw new Error('E-mail do aluno é obrigatório para envio de confirmação.');
      }

      const activeTransporter = transporter || createSmtpTransporter();
      const { subject, text, html } = buildPaymentConfirmationEmail({
        ...payload,
        supportWhatsappUrl,
      });

      const mailOptions = {
        from,
        to: payload.studentEmail,
        ...(adminEmail && adminEmail.toLowerCase() !== payload.studentEmail.toLowerCase()
          ? { bcc: adminEmail }
          : {}),
        subject,
        text,
        html,
      };

      const info = await activeTransporter.sendMail(mailOptions);
      return {
        messageId: info?.messageId || null,
        accepted: info?.accepted || [payload.studentEmail],
      };
    },
  };
}
