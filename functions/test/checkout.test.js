import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createApp } from '../src/app.js';
import { getInstallmentOptions, resolveOrderPricing } from '../src/pricing.js';
import { provisionStudentAccount } from '../src/studentProvisioning.js';
import { isValidCpf, isValidLuhn, validateCheckoutPayload } from '../src/validators.js';

function validCpf() {
  return '52998224725';
}

function validVisaNumber() {
  return '4111111111111111';
}

async function startTestServer(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        url: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

test('pricing computes authoritative cash and installment values', () => {
  const pix = resolveOrderPricing({ billingType: 'PIX' });
  assert.equal(pix.value, 997.0);
  assert.equal(pix.installmentCount, 1);

  const card1x = resolveOrderPricing({ billingType: 'CREDIT_CARD', installmentCount: 1 });
  assert.equal(card1x.value, 997.0);

  const card12x = resolveOrderPricing({ billingType: 'CREDIT_CARD', installmentCount: 12 });
  assert.equal(card12x.installmentCount, 12);
  assert.equal(card12x.totalValue, 1198.8);
  assert.equal(card12x.installmentValue, 99.9);

  assert.equal(getInstallmentOptions().length, 12);
});

test('validators check CPF, Luhn, and checkout payload', () => {
  assert.equal(isValidCpf(validCpf()), true);
  assert.equal(isValidCpf('11111111111'), false);
  assert.equal(isValidLuhn(validVisaNumber()), true);
  assert.equal(isValidLuhn('4111111111111112'), false);

  const bad = validateCheckoutPayload({
    billingType: 'PIX',
    customer: { name: 'Ana', email: 'bad', cpfCnpj: '123', mobilePhone: '99' },
  });
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.length >= 3);

  const goodPix = validateCheckoutPayload({
    billingType: 'PIX',
    customer: {
      name: 'Maria Clara Silva',
      email: 'maria@example.com',
      cpfCnpj: '529.982.247-25',
      mobilePhone: '(84) 99999-8888',
    },
  });
  assert.equal(goodPix.valid, true);
  assert.equal(goodPix.data.customer.cpfCnpj, '52998224725');
});

test('POST /api/checkout creates PIX payment and fetches QR code', async () => {
  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });

    if (url.includes('/customers?')) {
      return new Response(JSON.stringify({ data: [] }), { status: 200 });
    }
    if (url.endsWith('/customers') && init.method === 'POST') {
      return new Response(JSON.stringify({ id: 'cus_test_123' }), { status: 200 });
    }
    if (url.endsWith('/payments') && init.method === 'POST') {
      return new Response(
        JSON.stringify({
          id: 'pay_pix_123',
          status: 'PENDING',
          billingType: 'PIX',
          value: 997.0,
          invoiceUrl: 'https://www.asaas.com/i/pay_pix_123',
          externalReference: JSON.parse(init.body).externalReference,
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/payments/pay_pix_123/pixQrCode')) {
      return new Response(
        JSON.stringify({
          encodedImage: 'BASE64_QR',
          payload: '000201PIXCODE',
          expirationDate: '2026-12-01 23:59:59',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  let savedEnrollment = null;
  const app = createApp({
    getAsaasKey: () => 'test_key',
    fetchImpl: fakeFetch,
    saveEnrollment: async (id, data) => {
      savedEnrollment = { id, data };
    },
  });

  const { server, url } = await startTestServer(app);
  try {
    const res = await fetch(`${url}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingType: 'PIX',
        customer: {
          name: 'Joao Pedro Alves',
          email: 'joao@example.com',
          cpfCnpj: validCpf(),
          mobilePhone: '84999998888',
        },
      }),
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.payment.id, 'pay_pix_123');
    assert.equal(json.payment.value, 997.0);
    assert.equal(json.pix.payload, '000201PIXCODE');
    assert.equal(savedEnrollment.id, 'pay_pix_123');

    const paymentCall = calls.find((c) => c.url.endsWith('/payments'));
    assert.equal(paymentCall.body.value, 997.0);
    assert.equal(paymentCall.body.billingType, 'PIX');
  } finally {
    server.close();
  }
});

test('POST /api/checkout creates 12x CREDIT_CARD payment with remoteIp and no card leakage', async () => {
  const calls = [];
  const fakeFetch = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', body: init.body ? JSON.parse(init.body) : null });

    if (url.includes('/customers?')) {
      return new Response(JSON.stringify({ data: [{ id: 'cus_existing_1' }] }), { status: 200 });
    }
    if (url.endsWith('/payments') && init.method === 'POST') {
      return new Response(
        JSON.stringify({
          id: 'pay_cc_456',
          status: 'CONFIRMED',
          billingType: 'CREDIT_CARD',
          value: 1198.8,
          confirmedDate: '2026-11-28',
          invoiceUrl: 'https://www.asaas.com/i/pay_cc_456',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  let savedData = null;
  const app = createApp({
    getAsaasKey: () => 'test_key',
    fetchImpl: fakeFetch,
    saveEnrollment: async (_id, data) => {
      savedData = data;
    },
  });

  const { server, url } = await startTestServer(app);
  try {
    const res = await fetch(`${url}/api/checkout`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-forwarded-for': '200.10.20.30',
      },
      body: JSON.stringify({
        billingType: 'CREDIT_CARD',
        installmentCount: 12,
        customer: {
          name: 'Ana Beatriz Costa',
          email: 'ana@example.com',
          cpfCnpj: validCpf(),
          mobilePhone: '84988887777',
        },
        creditCard: {
          holderName: 'ANA B COSTA',
          number: validVisaNumber(),
          expiryMonth: '12',
          expiryYear: '2030',
          ccv: '123',
        },
        creditCardHolderInfo: {
          postalCode: '59056-000',
          addressNumber: '2274',
        },
      }),
    });

    assert.equal(res.status, 201);
    const json = await res.json();
    assert.equal(json.payment.paid, true);
    assert.equal(json.pricing.installmentCount, 12);
    assert.equal(json.pricing.installmentValue, 99.9);
    assert.equal(JSON.stringify(json).includes(validVisaNumber()), false);
    assert.equal(JSON.stringify(savedData).includes(validVisaNumber()), false);

    const paymentCall = calls.find((c) => c.url.endsWith('/payments'));
    assert.equal(paymentCall.body.installmentCount, 12);
    assert.equal(paymentCall.body.totalValue, 1198.8);
    assert.equal(paymentCall.body.remoteIp, '200.10.20.30');
  } finally {
    server.close();
  }
});

test('GET /api/payments/:id/status and POST /api/webhook/asaas behave securely', async () => {
  const fakeFetch = async (url) => {
    if (url.endsWith('/payments/pay_abc123')) {
      return new Response(
        JSON.stringify({
          id: 'pay_abc123',
          status: 'RECEIVED',
          billingType: 'PIX',
          value: 997.0,
          confirmedDate: '2026-11-28',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  let webhookUpdate = null;
  const app = createApp({
    getAsaasKey: () => 'test_key',
    getWebhookToken: () => 'secret-webhook-token',
    fetchImpl: fakeFetch,
    updateEnrollmentFromWebhook: async (id, data) => {
      webhookUpdate = { id, data };
    },
  });

  const { server, url } = await startTestServer(app);
  try {
    const badStatus = await fetch(`${url}/api/payments/invalid-id/status`);
    assert.equal(badStatus.status, 400);

    const okStatus = await fetch(`${url}/api/payments/pay_abc123/status`);
    assert.equal(okStatus.status, 200);
    const statusJson = await okStatus.json();
    assert.equal(statusJson.payment.paid, true);

    const badWebhook = await fetch(`${url}/api/webhook/asaas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'asaas-access-token': 'wrong',
      },
      body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_abc123', status: 'RECEIVED' } }),
    });
    assert.equal(badWebhook.status, 401);

    const okWebhook = await fetch(`${url}/api/webhook/asaas`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'asaas-access-token': 'secret-webhook-token',
      },
      body: JSON.stringify({ event: 'PAYMENT_RECEIVED', payment: { id: 'pay_abc123', status: 'RECEIVED' } }),
    });
    assert.equal(okWebhook.status, 200);
    assert.equal(webhookUpdate.id, 'pay_abc123');
    assert.equal(webhookUpdate.data.paid, true);
  } finally {
    server.close();
  }
});

test('confirmed payment triggers Render email service once with Bearer secret', async () => {
  const renderCalls = [];
  const fakeFetch = async (url, init = {}) => {
    if (url === 'https://email.example.onrender.com/send-payment-confirmation') {
      renderCalls.push({
        url,
        auth: init.headers?.Authorization,
        body: JSON.parse(init.body),
      });
      return new Response(JSON.stringify({ sent: true, messageId: 'msg_render_1' }), { status: 200 });
    }
    if (url.includes('/customers?')) {
      return new Response(JSON.stringify({ data: [{ id: 'cus_1' }] }), { status: 200 });
    }
    if (url.endsWith('/payments') && init.method === 'POST') {
      return new Response(
        JSON.stringify({
          id: 'pay_cc_render_1',
          status: 'CONFIRMED',
          billingType: 'CREDIT_CARD',
          value: 997.0,
          confirmedDate: '2026-11-28',
        }),
        { status: 200 }
      );
    }
    if (url.endsWith('/payments/pay_cc_render_1')) {
      return new Response(
        JSON.stringify({
          id: 'pay_cc_render_1',
          status: 'CONFIRMED',
          billingType: 'CREDIT_CARD',
          value: 997.0,
          confirmedDate: '2026-11-28',
        }),
        { status: 200 }
      );
    }
    return new Response('{}', { status: 404 });
  };

  const app = createApp({
    getAsaasKey: () => 'test_key',
    getRenderEmailUrl: () => 'https://email.example.onrender.com/send-payment-confirmation',
    getRenderEmailSecret: () => 'render-secret-123',
    fetchImpl: fakeFetch,
  });

  const { server, url } = await startTestServer(app);
  try {
    const res = await fetch(`${url}/api/checkout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        billingType: 'CREDIT_CARD',
        installmentCount: 1,
        customer: {
          name: 'Pedro Henrique Lima',
          email: 'pedro@example.com',
          cpfCnpj: validCpf(),
          mobilePhone: '84999990000',
        },
        creditCard: {
          holderName: 'PEDRO H LIMA',
          number: validVisaNumber(),
          expiryMonth: '12',
          expiryYear: '2030',
          ccv: '123',
        },
        creditCardHolderInfo: {
          postalCode: '59056-000',
          addressNumber: '100',
        },
      }),
    });
    assert.equal(res.status, 201);
    assert.equal(renderCalls.length, 1);
    assert.equal(renderCalls[0].auth, 'Bearer render-secret-123');
    assert.equal(renderCalls[0].body.studentEmail, 'pedro@example.com');

    // Polling status afterward should not send a duplicate email
    const statusRes = await fetch(`${url}/api/payments/pay_cc_render_1/status`);
    assert.equal(statusRes.status, 200);
    assert.equal(renderCalls.length, 1);
  } finally {
    server.close();
  }
});

test('provisionStudentAccount creates Firebase Auth user and Firestore access doc', async () => {
  const createdUsers = [];
  const savedDocs = {};

  const fakeAuth = {
    async getUserByEmail() {
      const err = new Error('not found');
      err.code = 'auth/user-not-found';
      throw err;
    },
    async createUser(input) {
      createdUsers.push(input);
      return { uid: 'uid_student_1', email: input.email, displayName: input.displayName };
    },
    async generatePasswordResetLink(email) {
      return `https://sistema-call.firebaseapp.com/__/auth/action?email=${encodeURIComponent(email)}`;
    },
  };

  const fakeDb = {
    collection(col) {
      return {
        doc(id) {
          return {
            async set(data) {
              savedDocs[`${col}/${id}`] = { ...(savedDocs[`${col}/${id}`] || {}), ...data };
            },
          };
        },
      };
    },
  };

  const result = await provisionStudentAccount({
    auth: fakeAuth,
    db: fakeDb,
    paymentId: 'pay_prov_1',
    externalReference: 'CALL-PROV-1',
    studentName: 'Fernanda Gomes',
    studentEmail: 'Fernanda@Example.com',
    studentPhone: '84999991111',
  });

  assert.equal(result.uid, 'uid_student_1');
  assert.equal(result.isNewUser, true);
  assert.ok(result.firstAccessUrl.includes('fernanda%40example.com'));
  assert.equal(savedDocs['users/uid_student_1'].accessActive, true);
  assert.equal(savedDocs['users/uid_student_1'].role, 'student');
  assert.equal(savedDocs['enrollments/pay_prov_1'].studentUid, 'uid_student_1');
});
