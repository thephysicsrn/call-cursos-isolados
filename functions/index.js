import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';

const asaasApiKey = defineSecret('ASAAS_API_KEY');

async function getAdminServices() {
  const { getApps, initializeApp } = await import('firebase-admin/app');
  if (!getApps().length) {
    initializeApp();
  }
  const [{ getAuth }, { getFirestore }] = await Promise.all([
    import('firebase-admin/auth'),
    import('firebase-admin/firestore'),
  ]);
  return { auth: getAuth(), db: getFirestore() };
}

async function saveEnrollment(paymentId, payload) {
  const { db } = await getAdminServices();
  await db.collection('enrollments').doc(paymentId).set(payload, { merge: true });
}

async function getEnrollment(paymentId) {
  const { db } = await getAdminServices();
  const snap = await db.collection('enrollments').doc(paymentId).get();
  return snap.exists ? snap.data() : null;
}

async function updateEnrollmentFromWebhook(paymentId, payload) {
  const { db } = await getAdminServices();
  await db.collection('enrollments').doc(paymentId).set(payload, { merge: true });
}

async function provisionStudent(payload) {
  const { auth, db } = await getAdminServices();
  const { provisionStudentAccount } = await import('./src/studentProvisioning.js');
  return provisionStudentAccount({ auth, db, ...payload });
}

let cachedApp = null;
async function getExpressApp() {
  if (!cachedApp) {
    const { createApp } = await import('./src/app.js');
    cachedApp = createApp({
      getAsaasKey: () => asaasApiKey.value() || process.env.ASAAS_API_KEY,
      getWebhookToken: () => process.env.ASAAS_WEBHOOK_TOKEN,
      getRenderEmailUrl: () => process.env.RENDER_EMAIL_URL,
      getRenderEmailSecret: () => process.env.RENDER_EMAIL_SECRET,
      saveEnrollment,
      getEnrollment,
      updateEnrollmentFromWebhook,
      provisionStudent,
    });
  }
  return cachedApp;
}

export const api = onRequest(
  {
    region: 'us-central1',
    secrets: [asaasApiKey],
    timeoutSeconds: 30,
    memory: '256MiB',
  },
  async (req, res) => {
    const app = await getExpressApp();
    return app(req, res);
  }
);
