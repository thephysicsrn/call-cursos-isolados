import crypto from 'node:crypto';
import cors from 'cors';
import express from 'express';
import { AsaasError, createAsaasClient, getDueDateYmd } from './asaasClient.js';
import { getInstallmentOptions, resolveOrderPricing } from './pricing.js';
import { sendConfirmationViaRender } from './renderEmailClient.js';
import { validateCheckoutPayload } from './validators.js';

const PAID_STATUSES = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);
const DEFAULT_ALLOWED_ORIGINS = [
  'https://sistema-call.web.app',
  'https://sistema-call.firebaseapp.com',
  'https://www.callnatal.com.br',
  'https://callnatal.com.br',
];

function buildCorsOptions(allowedOriginsEnv) {
  const configured = String(allowedOriginsEnv ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedSet = new Set(configured.length > 0 ? configured : DEFAULT_ALLOWED_ORIGINS);

  return {
    origin(origin, callback) {
      if (!origin) return callback(null, true);
      if (allowedSet.has(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  };
}

function getClientIp(req) {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a ?? ''), 'utf8');
  const bufB = Buffer.from(String(b ?? ''), 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function formatSafePaymentStatus(payment) {
  const status = String(payment?.status ?? 'PENDING').toUpperCase();
  return {
    id: payment.id,
    status,
    paid: PAID_STATUSES.has(status),
    billingType: payment.billingType,
    value: payment.value,
    dueDate: payment.dueDate ?? null,
    confirmedDate: payment.confirmedDate ?? payment.paymentDate ?? null,
    invoiceUrl: payment.invoiceUrl ?? null,
    bankSlipUrl: payment.bankSlipUrl ?? null,
    externalReference: payment.externalReference ?? null,
  };
}

/**
 * Builds the Express application for CaLL Online payments.
 */
export function createApp({
  getAsaasKey,
  getWebhookToken = () => process.env.ASAAS_WEBHOOK_TOKEN,
  getRenderEmailUrl = () => process.env.RENDER_EMAIL_URL,
  getRenderEmailSecret = () => process.env.RENDER_EMAIL_SECRET,
  baseUrl = process.env.ASAAS_BASE_URL || 'https://api.asaas.com/v3',
  allowedOrigins = process.env.ALLOWED_ORIGINS,
  saveEnrollment = async () => {},
  getEnrollment = async () => null,
  updateEnrollmentFromWebhook = async () => {},
  provisionStudent = async () => null,
  fetchImpl = globalThis.fetch,
} = {}) {
  const app = express();
  app.set('trust proxy', true);
  app.use(cors(buildCorsOptions(allowedOrigins)));
  app.use(express.json({ limit: '1mb' }));

  const emailedPayments = new Set();
  const provisionedPayments = new Set();

  async function handleConfirmedPayment({
    safePayment,
    rawPayment,
    fallbackStudent,
    installmentCount,
    asaas,
  }) {
    if (!safePayment?.paid || !safePayment?.id) return;

    let enrollment = null;
    try {
      enrollment = await getEnrollment(safePayment.id);
    } catch {
      enrollment = null;
    }

    let studentName = fallbackStudent?.name || enrollment?.studentName || '';
    let studentEmail = fallbackStudent?.email || enrollment?.studentEmail || '';
    let studentPhone = fallbackStudent?.mobilePhone || enrollment?.studentPhone || '';

    if ((!studentEmail || !studentName) && rawPayment?.customer && asaas) {
      try {
        const customer = await asaas.getCustomer(rawPayment.customer);
        studentName = studentName || customer?.name || '';
        studentEmail = studentEmail || customer?.email || '';
        studentPhone = studentPhone || customer?.mobilePhone || customer?.phone || '';
      } catch {
        // Ignore customer lookup errors; provisioning & email are best-effort
      }
    }

    let firstAccessUrl = null;
    if (studentEmail && !provisionedPayments.has(safePayment.id) && !enrollment?.provisionedAt) {
      try {
        const provisioned = await provisionStudent({
          paymentId: safePayment.id,
          externalReference: safePayment.externalReference || enrollment?.externalReference || null,
          studentName: studentName || 'Aluno(a)',
          studentEmail,
          studentPhone,
        });
        if (provisioned?.uid) {
          provisionedPayments.add(safePayment.id);
          firstAccessUrl = provisioned.firstAccessUrl || null;
        }
      } catch (err) {
        console.warn('Student account provisioning skipped:', err?.message);
      }
    }

    if (emailedPayments.has(safePayment.id) || enrollment?.confirmationEmailSent) {
      emailedPayments.add(safePayment.id);
      return;
    }

    const renderEmailUrl =
      typeof getRenderEmailUrl === 'function' ? getRenderEmailUrl() : process.env.RENDER_EMAIL_URL;
    if (!renderEmailUrl || !studentEmail) return;

    const renderEmailSecret =
      typeof getRenderEmailSecret === 'function'
        ? getRenderEmailSecret()
        : process.env.RENDER_EMAIL_SECRET;

    try {
      const result = await sendConfirmationViaRender({
        renderEmailUrl,
        renderEmailSecret,
        fetchImpl,
        payload: {
          paymentId: safePayment.id,
          externalReference: safePayment.externalReference || enrollment?.externalReference || null,
          studentName: studentName || 'Aluno(a)',
          studentEmail,
          billingType: safePayment.billingType,
          installmentCount: installmentCount || enrollment?.installmentCount || 1,
          value: safePayment.value,
          confirmedDate: safePayment.confirmedDate,
          invoiceUrl: safePayment.invoiceUrl,
          ...(firstAccessUrl ? { firstAccessUrl } : {}),
        },
      });

      if (result?.sent || result?.duplicate) {
        emailedPayments.add(safePayment.id);
        await saveEnrollment(safePayment.id, {
          confirmationEmailSent: true,
          confirmationEmailSentAt: new Date().toISOString(),
        }).catch(() => {});
      }
    } catch (err) {
      console.warn('Render confirmation email failed:', err?.message);
    }
  }

  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, service: 'call-online-payments' });
  });

  router.get('/plans', (_req, res) => {
    res.json({
      course: 'CaLL Online • Redação + Linguagens (12 meses)',
      cashPrice: 997.0,
      installmentTotal: 1198.8,
      installments: getInstallmentOptions(),
    });
  });

  router.post('/checkout', async (req, res) => {
    const validation = validateCheckoutPayload(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        error: validation.errors[0],
        errors: validation.errors,
      });
    }

    const data = validation.data;
    const apiKey = typeof getAsaasKey === 'function' ? getAsaasKey() : process.env.ASAAS_API_KEY;

    try {
      const pricing = resolveOrderPricing({
        billingType: data.billingType,
        installmentCount: data.installmentCount,
      });

      const asaas = createAsaasClient({ apiKey, baseUrl, fetchImpl });
      const asaasCustomer = await asaas.findOrCreateCustomer(data.customer);
      const externalReference = `CALL-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const dueDate = getDueDateYmd(pricing.billingType);

      const paymentPayload = {
        customer: asaasCustomer.id,
        billingType: pricing.billingType,
        dueDate,
        description: pricing.description,
        externalReference,
      };

      if (pricing.billingType === 'CREDIT_CARD') {
        if (pricing.installmentCount > 1) {
          paymentPayload.installmentCount = pricing.installmentCount;
          paymentPayload.totalValue = pricing.totalValue;
        } else {
          paymentPayload.value = pricing.value;
        }
        paymentPayload.creditCard = data.creditCard;
        paymentPayload.creditCardHolderInfo = data.creditCardHolderInfo;
        paymentPayload.remoteIp = getClientIp(req);
      } else {
        paymentPayload.value = pricing.value;
      }

      const payment = await asaas.createPayment(paymentPayload);

      let pix = null;
      let boleto = null;

      if (pricing.billingType === 'PIX') {
        const qr = await asaas.getPixQrCode(payment.id);
        pix = {
          encodedImage: qr.encodedImage ?? null,
          payload: qr.payload ?? null,
          expirationDate: qr.expirationDate ?? null,
        };
      } else if (pricing.billingType === 'BOLETO') {
        let identificationField = null;
        try {
          const fieldData = await asaas.getBoletoIdentificationField(payment.id);
          identificationField = fieldData?.identificationField ?? null;
        } catch {
          identificationField = null;
        }
        boleto = {
          identificationField,
          bankSlipUrl: payment.bankSlipUrl ?? null,
          invoiceUrl: payment.invoiceUrl ?? null,
          dueDate: payment.dueDate ?? dueDate,
        };
      }

      const safePayment = formatSafePaymentStatus(payment);

      await saveEnrollment(payment.id, {
        paymentId: payment.id,
        externalReference,
        status: safePayment.status,
        paid: safePayment.paid,
        billingType: pricing.billingType,
        installmentCount: pricing.installmentCount,
        value: pricing.totalValue,
        customerId: asaasCustomer.id,
        studentName: data.customer.name,
        studentEmail: data.customer.email,
        studentPhone: data.customer.mobilePhone,
        invoiceUrl: safePayment.invoiceUrl,
        createdAt: new Date().toISOString(),
      }).catch((err) => {
        console.warn('Firestore saveEnrollment skipped:', err?.message);
      });

      if (safePayment.paid) {
        await handleConfirmedPayment({
          safePayment,
          rawPayment: payment,
          fallbackStudent: data.customer,
          installmentCount: pricing.installmentCount,
          asaas,
        });
      }

      return res.status(201).json({
        payment: safePayment,
        pricing: {
          billingType: pricing.billingType,
          installmentCount: pricing.installmentCount,
          installmentValue: pricing.installmentValue,
          totalValue: pricing.totalValue,
        },
        pix,
        boleto,
      });
    } catch (err) {
      if (err instanceof AsaasError) {
        return res.status(err.statusCode).json({
          error: err.message,
          details: err.details,
        });
      }
      console.error('Unexpected checkout error:', err?.message);
      return res.status(500).json({
        error: 'Erro interno ao processar seu pagamento. Tente novamente.',
      });
    }
  });

  router.get('/payments/:id/status', async (req, res) => {
    const paymentId = String(req.params.id ?? '').trim();
    if (!/^pay_[a-zA-Z0-9_-]+$/.test(paymentId)) {
      return res.status(400).json({ error: 'Identificador de pagamento inválido.' });
    }

    const apiKey = typeof getAsaasKey === 'function' ? getAsaasKey() : process.env.ASAAS_API_KEY;

    try {
      const asaas = createAsaasClient({ apiKey, baseUrl, fetchImpl });
      const payment = await asaas.getPayment(paymentId);
      const safePayment = formatSafePaymentStatus(payment);

      if (safePayment.paid) {
        await handleConfirmedPayment({
          safePayment,
          rawPayment: payment,
          asaas,
        });
      }

      return res.json({ payment: safePayment });
    } catch (err) {
      if (err instanceof AsaasError) {
        return res.status(err.statusCode).json({ error: err.message });
      }
      return res.status(500).json({ error: 'Erro ao consultar status do pagamento.' });
    }
  });

  router.post('/webhook/asaas', async (req, res) => {
    const expectedToken =
      typeof getWebhookToken === 'function' ? getWebhookToken() : process.env.ASAAS_WEBHOOK_TOKEN;

    if (expectedToken) {
      const providedToken = req.headers['asaas-access-token'];
      if (!safeEqual(providedToken, expectedToken)) {
        return res.status(401).json({ error: 'Token de webhook inválido.' });
      }
    }

    const event = String(req.body?.event ?? '').trim();
    const payment = req.body?.payment;
    if (payment?.id) {
      const safePayment = formatSafePaymentStatus(payment);
      await updateEnrollmentFromWebhook(payment.id, {
        event,
        status: safePayment.status,
        paid: safePayment.paid,
        confirmedDate: safePayment.confirmedDate,
        updatedAt: new Date().toISOString(),
      }).catch((err) => {
        console.warn('Firestore webhook update skipped:', err?.message);
      });

      if (safePayment.paid) {
        const apiKey = typeof getAsaasKey === 'function' ? getAsaasKey() : process.env.ASAAS_API_KEY;
        const asaas = apiKey ? createAsaasClient({ apiKey, baseUrl, fetchImpl }) : null;
        await handleConfirmedPayment({
          safePayment,
          rawPayment: payment,
          asaas,
        });
      }
    }

    return res.json({ received: true });
  });

  // Mount on both /api (Firebase Hosting rewrite) and / (direct Cloud Function URL)
  app.use('/api', router);
  app.use('/', router);

  return app;
}
