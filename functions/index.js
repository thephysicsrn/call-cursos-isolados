import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { createApp } from './src/app.js';

if (!getApps().length) {
  initializeApp();
}

const asaasApiKey = defineSecret('ASAAS_API_KEY');

async function saveEnrollment(paymentId, payload) {
  const db = getFirestore();
  await db.collection('enrollments').doc(paymentId).set(payload, { merge: true });
}

async function getEnrollment(paymentId) {
  const db = getFirestore();
  const snap = await db.collection('enrollments').doc(paymentId).get();
  return snap.exists ? snap.data() : null;
}

async function updateEnrollmentFromWebhook(paymentId, payload) {
  const db = getFirestore();
  await db.collection('enrollments').doc(paymentId).set(payload, { merge: true });
}

const app = createApp({
  getAsaasKey: () => asaasApiKey.value() || process.env.ASAAS_API_KEY,
  getWebhookToken: () => process.env.ASAAS_WEBHOOK_TOKEN,
  getRenderEmailUrl: () => process.env.RENDER_EMAIL_URL,
  getRenderEmailSecret: () => process.env.RENDER_EMAIL_SECRET,
  saveEnrollment,
  getEnrollment,
  updateEnrollmentFromWebhook,
});

export const api = onRequest(
  {
    region: 'us-central1',
    secrets: [asaasApiKey],
    timeoutSeconds: 30,
    memory: '256MiB',
  },
  app
);
