import crypto from 'node:crypto';
import express from 'express';
import { createMailer } from './mailer.js';

const PAID_EVENTS = new Set(['PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED']);
const PAID_STATUSES = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email ?? '').trim());
}

async function fetchAsaasCustomer({ customerId, apiKey, baseUrl, fetchImpl }) {
  if (!customerId || !apiKey) return null;
  const url = `${baseUrl.replace(/\/+$/, '')}/customers/${encodeURIComponent(customerId)}`;
  const res = await fetchImpl(url, {
    headers: {
      access_token: apiKey,
      Accept: 'application/json',
      'User-Agent': 'CallOnlineRenderMailer/1.0',
    },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) return null;
  return res.json();
}

/**
 * Creates the Render Express service for sending payment confirmation emails.
 */
export function createEmailApp({
  serviceSecret = process.env.EMAIL_SERVICE_SECRET,
  asaasWebhookToken = process.env.ASAAS_WEBHOOK_TOKEN,
  asaasApiKey = process.env.ASAAS_API_KEY,
  asaasBaseUrl = process.env.ASAAS_BASE_URL || 'https://api.asaas.com/v3',
  mailer = createMailer(),
  fetchImpl = globalThis.fetch,
} = {}) {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  const sentPayments = new Set();

  function rememberSent(paymentId) {
    if (!paymentId) return;
    if (sentPayments.size > 5000) {
      const oldest = sentPayments.values().next().value;
      sentPayments.delete(oldest);
    }
    sentPayments.add(paymentId);
  }

  app.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'call-online-email-render' });
  });

  app.post('/send-payment-confirmation', async (req, res) => {
    if (serviceSecret) {
      const authHeader = String(req.headers.authorization ?? '');
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const provided = bearer || req.headers['x-service-secret'];
      if (!safeEqual(provided, serviceSecret)) {
        return res.status(401).json({ error: 'Não autorizado.' });
      }
    }

    const body = req.body || {};
    const paymentId = String(body.paymentId || '').trim();
    const studentEmail = String(body.studentEmail || body.email || '').trim().toLowerCase();
    const studentName = String(body.studentName || body.name || 'Aluno(a)').trim();

    if (!isValidEmail(studentEmail)) {
      return res.status(400).json({ error: 'E-mail do aluno inválido ou ausente.' });
    }

    if (paymentId && sentPayments.has(paymentId)) {
      return res.json({ sent: false, duplicate: true, paymentId });
    }

    try {
      const result = await mailer.sendPaymentConfirmation({
        studentName,
        studentEmail,
        paymentId,
        externalReference: body.externalReference || null,
        billingType: body.billingType || 'PIX',
        installmentCount: body.installmentCount || 1,
        value: body.value ?? 997.0,
        confirmedDate: body.confirmedDate || null,
        invoiceUrl: body.invoiceUrl || null,
        firstAccessUrl: body.firstAccessUrl || null,
      });

      rememberSent(paymentId);
      return res.json({ sent: true, paymentId: paymentId || null, ...result });
    } catch (err) {
      console.error('Erro ao enviar e-mail de confirmação:', err?.message);
      return res.status(500).json({ error: 'Falha ao enviar e-mail de confirmação.' });
    }
  });

  app.post('/webhook/asaas', async (req, res) => {
    if (asaasWebhookToken) {
      const provided = req.headers['asaas-access-token'];
      if (!safeEqual(provided, asaasWebhookToken)) {
        return res.status(401).json({ error: 'Token de webhook inválido.' });
      }
    }

    const event = String(req.body?.event ?? '').trim().toUpperCase();
    const payment = req.body?.payment;
    const status = String(payment?.status ?? '').trim().toUpperCase();

    if (!payment?.id || (!PAID_EVENTS.has(event) && !PAID_STATUSES.has(status))) {
      return res.json({ received: true, ignored: true });
    }

    if (sentPayments.has(payment.id)) {
      return res.json({ received: true, duplicate: true, paymentId: payment.id });
    }

    try {
      let studentEmail = payment.customerEmail || req.body?.customer?.email || '';
      let studentName = payment.customerName || req.body?.customer?.name || '';

      if ((!studentEmail || !studentName) && payment.customer && asaasApiKey) {
        const customer = await fetchAsaasCustomer({
          customerId: payment.customer,
          apiKey: asaasApiKey,
          baseUrl: asaasBaseUrl,
          fetchImpl,
        });
        if (customer) {
          studentEmail = studentEmail || customer.email || '';
          studentName = studentName || customer.name || '';
        }
      }

      if (!isValidEmail(studentEmail)) {
        return res.status(202).json({
          received: true,
          sent: false,
          reason: 'E-mail do cliente indisponível para este webhook.',
        });
      }

      const result = await mailer.sendPaymentConfirmation({
        studentName: studentName || 'Aluno(a)',
        studentEmail,
        paymentId: payment.id,
        externalReference: payment.externalReference || null,
        billingType: payment.billingType,
        installmentCount: payment.installmentCount || 1,
        value: payment.value,
        confirmedDate: payment.confirmedDate || payment.paymentDate || null,
        invoiceUrl: payment.invoiceUrl || null,
      });

      rememberSent(payment.id);
      return res.json({ received: true, sent: true, paymentId: payment.id, ...result });
    } catch (err) {
      console.error('Erro ao processar webhook Asaas no Render:', err?.message);
      return res.status(500).json({ error: 'Falha ao enviar e-mail do webhook.' });
    }
  });

  return app;
}
