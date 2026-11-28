export const PLAN_ID = 'call-online-anual';
export const ACCESS_DURATION_DAYS = 365;

export function computeAccessExpirationIso(fromDate = new Date(), days = ACCESS_DURATION_DAYS) {
  const expires = new Date(fromDate.getTime());
  expires.setUTCDate(expires.getUTCDate() + days);
  return expires.toISOString();
}

/**
 * Ensures a Firebase Auth account and Firestore `users/{uid}` access profile exist
 * for a student whose payment was confirmed.
 */
export async function provisionStudentAccount({
  auth,
  db,
  paymentId,
  externalReference,
  studentName,
  studentEmail,
  studentPhone,
  actionContinueUrl = 'https://sistema-call.web.app/aluno',
}) {
  if (!auth || !db || !studentEmail) {
    return null;
  }

  const normalizedEmail = String(studentEmail).trim().toLowerCase();
  const displayName = String(studentName || 'Aluno CaLL Online').trim();

  let userRecord = null;
  let isNewUser = false;

  try {
    userRecord = await auth.getUserByEmail(normalizedEmail);
  } catch (err) {
    if (err?.code !== 'auth/user-not-found') {
      throw err;
    }
  }

  if (!userRecord) {
    userRecord = await auth.createUser({
      email: normalizedEmail,
      displayName,
      emailVerified: false,
      disabled: false,
    });
    isNewUser = true;
  } else if (displayName && !userRecord.displayName) {
    await auth.updateUser(userRecord.uid, { displayName }).catch(() => {});
  }

  const nowIso = new Date().toISOString();
  const accessExpiresAt = computeAccessExpirationIso();

  const userProfile = {
    uid: userRecord.uid,
    email: normalizedEmail,
    name: displayName,
    phone: String(studentPhone || '').trim(),
    role: 'student',
    accessActive: true,
    plan: PLAN_ID,
    accessExpiresAt,
    lastPaymentId: paymentId,
    updatedAt: nowIso,
  };

  if (isNewUser) {
    userProfile.createdAt = nowIso;
  }

  await db.collection('users').doc(userRecord.uid).set(userProfile, { merge: true });

  if (paymentId) {
    await db
      .collection('enrollments')
      .doc(paymentId)
      .set(
        {
          studentUid: userRecord.uid,
          externalReference: externalReference || null,
          provisionedAt: nowIso,
        },
        { merge: true }
      );
  }

  // Generate a first-access password setup link for newly created accounts
  let firstAccessUrl = null;
  if (isNewUser && typeof auth.generatePasswordResetLink === 'function') {
    try {
      firstAccessUrl = await auth.generatePasswordResetLink(normalizedEmail, {
        url: actionContinueUrl,
        handleCodeInApp: false,
      });
    } catch (err) {
      console.warn('Password reset link generation skipped:', err?.message);
    }
  }

  return {
    uid: userRecord.uid,
    email: normalizedEmail,
    isNewUser,
    accessExpiresAt,
    firstAccessUrl,
  };
}
