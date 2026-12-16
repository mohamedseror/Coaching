/* global console */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const rules = readFileSync('firestore.rules', 'utf8');
const testEnv = await initializeTestEnvironment({
  projectId: 'free-tier-rules-test',
  firestore: { rules, host: '127.0.0.1', port: 8080 }
});

const baseUser = {
  email: 'client@example.com',
  displayName: 'Client',
  role: 'client',
  subscriptionStatus: 'pending',
  accountApproved: false,
  packageId: 'momentum'
};

async function seed(uid, extra = {}) {
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'users', uid), { ...baseUser, ...extra });
  });
}

function authed(uid) {
  return testEnv.authenticatedContext(uid, { email: `${uid}@example.com`, email_verified: true });
}

console.log('Testing Firestore security rules (free-tier field protection)...');

try {
  const uid = 'free-client';
  await seed(uid);

  // A client may edit ordinary profile fields.
  await updateDoc(doc(authed(uid).firestore(), 'users', uid), { displayName: 'Renamed' });

  // But never the free-week fields. These are the exact writes a tampered UI
  // or a direct Firestore call would try in order to extend/restart the week.
  await assert.rejects(
    updateDoc(doc(authed(uid).firestore(), 'users', uid), { plan: 'free' }),
    /permission-denied/i,
    'Client must not write plan'
  );
  await assert.rejects(
    updateDoc(doc(authed(uid).firestore(), 'users', uid), { freeStartedAt: new Date() }),
    /permission-denied/i,
    'Client must not write freeStartedAt'
  );
  await assert.rejects(
    updateDoc(doc(authed(uid).firestore(), 'users', uid), { freeEndsAt: new Date(Date.now() + 99 * 86400000) }),
    /permission-denied/i,
    'Client must not write freeEndsAt'
  );

  // A brand-new account cannot self-assign a free week at creation time.
  await assert.rejects(
    setDoc(doc(authed('brand-new').firestore(), 'users', 'brand-new'), { ...baseUser, plan: 'free' }),
    /permission-denied/i,
    'Client must not create a free account'
  );
  await setDoc(doc(authed('brand-new-ok').firestore(), 'users', 'brand-new-ok'), baseUser);

  // Admins retain full control (plan changes, extend / revoke).
  const adminUid = 'admin-user';
  await seed(adminUid, { role: 'admin', subscriptionStatus: 'active', accountApproved: true });
  await updateDoc(doc(authed(adminUid).firestore(), 'users', uid), {
    plan: 'free',
    freeStartedAt: new Date(),
    freeEndsAt: new Date(Date.now() + 7 * 86400000)
  });

  // Existing paid-content gates stay intact: a free (pending) account still
  // cannot read coach-built plans; an active paid account still can.
  await seed('paid-client', { subscriptionStatus: 'active', accountApproved: true });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'free-client'), { body: 'coach plan' });
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'paid-client'), { body: 'coach plan' });
  });
  await assert.rejects(
    getDoc(doc(authed(uid).firestore(), 'nutritionPlans', uid)),
    /permission-denied/i,
    'Free account must not read coach nutrition plan'
  );
  const paidPlan = await getDoc(doc(authed('paid-client').firestore(), 'nutritionPlans', 'paid-client'));
  assert.strictEqual(paidPlan.exists(), true, 'Paid account keeps access');

  // Daily tracking stays available to the free account (already owner-only).
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'dailyLogs', `${uid}_2026-01-01`), { userId: uid });
  });
  const log = await getDoc(doc(authed(uid).firestore(), 'dailyLogs', `${uid}_2026-01-01`));
  assert.strictEqual(log.exists(), true, 'Free account keeps daily tracking access');

  console.log('ALL FIRESTORE RULES TESTS PASSED SUCCESSFULLY! ✅');
} finally {
  await testEnv.cleanup();
}
