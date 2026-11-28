import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createEmailApp } from '../src/app.js';
import { buildPaymentConfirmationEmail } from '../src/emailTemplate.js';
import { createMailer } from '../src/mailer.js';

async function startServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('email template escapes HTML and formats payment details', () => {
  const email = buildPaymentConfirmationEmail({
    studentName: 'Maria <script>alert(1)</script> Silva',
    paymentId: 'pay_123',
    externalReference: 'CALL-100',
    billingType: 'CREDIT_CARD',
    installmentCount: 12,
    value: 1198.8,
    confirmedDate: '2026-11-28',
    invoiceUrl: 'https://www.asaas.com/i/pay_123',
  });

  assert.match(email.subject, /CALL-100/);
  assert.equal(email.html.includes('<script>'), false);
  assert.match(email.html, /&lt;script&gt;/);
  assert.match(email.html, /Cartão de Crédito \(12x sem juros\)/);
  assert.match(email.text, /CALL-100/);
});

test('POST /send-payment-confirmation validates secret, sends once, and deduplicates', async () => {
  const sentMessages = [];
  const fakeTransporter = {
    async sendMail(opts) {
      sentMessages.push(opts);
      return { messageId: 'msg_001', accepted: [opts.to] };
    },
  };

  const app = createEmailApp({
    serviceSecret: 'super-secret',
    mailer: createMailer({
      transporter: fakeTransporter,
      from: 'CaLL Online <secretaria@callnatal.com.br>',
      adminEmail: 'secretaria@callnatal.com.br',
    }),
  });

  const { server, url } = await startServer(app);
  try {
    const unauth = await fetch(`${url}/send-payment-confirmation`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentEmail: 'aluno@example.com' }),
    });
    assert.equal(unauth.status, 401);

    const ok = await fetch(`${url}/send-payment-confirmation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer super-secret',
      },
      body: JSON.stringify({
        paymentId: 'pay_pix_999',
        externalReference: 'CALL-999',
        studentName: 'Lucas Andrade',
        studentEmail: 'lucas@example.com',
        billingType: 'PIX',
        value: 997.0,
      }),
    });
    assert.equal(ok.status, 200);
    const json1 = await ok.json();
    assert.equal(json1.sent, true);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, 'lucas@example.com');
    assert.equal(sentMessages[0].bcc, 'secretaria@callnatal.com.br');

    const dup = await fetch(`${url}/send-payment-confirmation`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer super-secret',
      },
      body: JSON.stringify({
        paymentId: 'pay_pix_999',
        studentName: 'Lucas Andrade',
        studentEmail: 'lucas@example.com',
      }),
    });
    assert.equal(dup.status, 200);
    const json2 = await dup.json();
    assert.equal(json2.duplicate, true);
    assert.equal(sentMessages.length, 1);
  } finally {
    server.close();
  }
});

test('POST /webhook/asaas fetches customer email from Asaas when omitted and sends confirmation', async () => {
  const sentMessages = [];
  const fakeTransporter = {
    async sendMail(opts) {
      sentMessages.push(opts);
      return { messageId: 'msg_002', accepted: [opts.to] };
    },
  };

  const fakeFetch = async (url) => {
    if (url.endsWith('/customers/cus_123')) {
      return new Response(
        JSON.stringify({ id: 'cus_123', name: 'Carla Souza', email: 'carla@example.com' }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const app = createEmailApp({
    asaasWebhookToken: 'wh-token',
    asaasApiKey: 'asaas-key',
    fetchImpl: fakeFetch,
    mailer: createMailer({ transporter: fakeTransporter, from: 'CaLL <secretaria@callnatal.com.br>' }),
  });

  const { server, url } = await startServer(app);
  try {
    const res = await fetch(`${url}/webhook/asaas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'asaas-access-token': 'wh-token',
      },
      body: JSON.stringify({
        event: 'PAYMENT_CONFIRMED',
        payment: {
          id: 'pay_wh_1',
          status: 'CONFIRMED',
          billingType: 'PIX',
          value: 997.0,
          customer: 'cus_123',
        },
      }),
    });

    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.sent, true);
    assert.equal(sentMessages.length, 1);
    assert.equal(sentMessages[0].to, 'carla@example.com');
  } finally {
    server.close();
  }
});
