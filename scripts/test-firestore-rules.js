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

  // Existing paid-content gates stay intact: a pending account still cannot
  // read coach-built plans; an active paid account still can.
  await seed('pending-plan-client');
  await seed('paid-client', { subscriptionStatus: 'active', accountApproved: true });
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'pending-plan-client'), { body: 'coach plan' });
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'paid-client'), { body: 'coach plan' });
    await setDoc(doc(context.firestore(), 'users', 'free-plan-client'), {
      ...baseUser,
      plan: 'free',
      freeEndsAt: new Date(Date.now() + 5 * 86400000)
    });
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'free-plan-client'), { body: 'free coach plan' });
    await setDoc(doc(context.firestore(), 'users', 'expired-plan-client'), {
      ...baseUser,
      plan: 'free',
      freeEndsAt: new Date(Date.now() - 86400000)
    });
    await setDoc(doc(context.firestore(), 'nutritionPlans', 'expired-plan-client'), { body: 'expired coach plan' });
  });
  await assert.rejects(
    getDoc(doc(authed('pending-plan-client').firestore(), 'nutritionPlans', 'pending-plan-client')),
    /permission-denied/i,
    'Pending account must not read coach nutrition plan'
  );
  const paidPlan = await getDoc(doc(authed('paid-client').firestore(), 'nutritionPlans', 'paid-client'));
  assert.strictEqual(paidPlan.exists(), true, 'Paid account keeps access');
  const freePlan = await getDoc(doc(authed('free-plan-client').firestore(), 'nutritionPlans', 'free-plan-client'));
  assert.strictEqual(freePlan.exists(), true, 'Active free account can read its coach-built plan');
  await assert.rejects(
    getDoc(doc(authed('expired-plan-client').firestore(), 'nutritionPlans', 'expired-plan-client')),
    /permission-denied/i,
    'Expired free account must not read coach-built plan'
  );

  // Daily tracking stays available to the free account (already owner-only).
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'dailyLogs', `${uid}_2026-01-01`), { userId: uid });
  });
  const log = await getDoc(doc(authed(uid).firestore(), 'dailyLogs', `${uid}_2026-01-01`));
  assert.strictEqual(log.exists(), true, 'Free account keeps daily tracking access');

  // Active free week: can read only preview videos; non-preview and expired are blocked.
  const freeActiveUid = 'free-active-video';
  const freeExpiredUid = 'free-expired-video';
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const now = Date.now();
    await setDoc(doc(context.firestore(), 'users', freeActiveUid), {
      ...baseUser,
      plan: 'free',
      freeStartedAt: new Date(now - 2 * 86400000),
      freeEndsAt: new Date(now + 5 * 86400000)
    });
    await setDoc(doc(context.firestore(), 'users', freeExpiredUid), {
      ...baseUser,
      plan: 'free',
      freeStartedAt: new Date(now - 10 * 86400000),
      freeEndsAt: new Date(now - 86400000)
    });
    await setDoc(doc(context.firestore(), 'videos', 'preview-video'), { title: 'Preview', freePreview: true });
    await setDoc(doc(context.firestore(), 'videos', 'locked-video'), { title: 'Locked', freePreview: false });
  });
  const previewRead = await getDoc(doc(authed(freeActiveUid).firestore(), 'videos', 'preview-video'));
  assert.strictEqual(previewRead.exists(), true, 'Active free user can read preview video');
  await assert.rejects(
    getDoc(doc(authed(freeActiveUid).firestore(), 'videos', 'locked-video')),
    /permission-denied/i,
    'Active free user must not read non-preview video'
  );
  await assert.rejects(
    getDoc(doc(authed(freeExpiredUid).firestore(), 'videos', 'preview-video')),
    /permission-denied/i,
    'Expired free user must not read preview video'
  );

  // Proposed plans and coach files are paid-only.
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'proposedPlans', 'plan-free'), { userId: freeActiveUid, body: 'x' });
    await setDoc(doc(context.firestore(), 'proposedPlans', 'plan-paid'), { userId: 'paid-client', body: 'x' });
    await setDoc(doc(context.firestore(), 'clientFiles', 'file-free'), { clientId: freeActiveUid, name: 'x' });
    await setDoc(doc(context.firestore(), 'clientFiles', 'file-paid'), { clientId: 'paid-client', name: 'x' });
  });
  await assert.rejects(
    getDoc(doc(authed(freeActiveUid).firestore(), 'proposedPlans', 'plan-free')),
    /permission-denied/i,
    'Free user must not read own proposed plan'
  );
  await assert.rejects(
    setDoc(doc(authed(freeActiveUid).firestore(), 'proposedPlans', 'plan-created-free'), { userId: freeActiveUid, body: 'x' }),
    /permission-denied/i,
    'Free user must not create proposed plan'
  );
  const paidOwnPlan = await getDoc(doc(authed('paid-client').firestore(), 'proposedPlans', 'plan-paid'));
  assert.strictEqual(paidOwnPlan.exists(), true, 'Paid client keeps proposed plan access');
  await assert.rejects(
    getDoc(doc(authed(freeActiveUid).firestore(), 'clientFiles', 'file-free')),
    /permission-denied/i,
    'Free user must not read own coach file'
  );
  const paidOwnFile = await getDoc(doc(authed('paid-client').firestore(), 'clientFiles', 'file-paid'));
  assert.strictEqual(paidOwnFile.exists(), true, 'Paid client keeps coach file access');

  // Regression: paid/paid-expired/paused/pending/unapproved/admin access for
  // proposedPlans and clientFiles. Old rules required only signed-in owner.
  // New rules require paid/admin (canReadPaidContent) for these collections.
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const profiles = {
      'paid-expired-client': { ...baseUser, role: 'client', subscriptionStatus: 'expired', accountApproved: true, purchasedAt: new Date(Date.now() - 40*86400000), purchaseSnapshot: { packageId: 'momentum', durationMonths: 1 } },
      'paused-client': { ...baseUser, role: 'client', subscriptionStatus: 'paused', accountApproved: true },
      'pending-client': { ...baseUser, role: 'client', subscriptionStatus: 'pending', accountApproved: false },
      'unapproved-client': { ...baseUser, role: 'client', subscriptionStatus: 'active', accountApproved: false },
      'paid-active-client': { ...baseUser, role: 'client', subscriptionStatus: 'active', accountApproved: true }
    };
    for (const [id, p] of Object.entries(profiles)) {
      await setDoc(doc(context.firestore(), 'users', id), p);
      await setDoc(doc(context.firestore(), 'proposedPlans', 'plan-' + id), { userId: id, body: 'x' });
      await setDoc(doc(context.firestore(), 'clientFiles', 'file-' + id), { clientId: id, name: 'x' });
    }
  });
  const canRead2 = async (uid, coll, id) => {
    try { await getDoc(doc(authed(uid).firestore(), coll, id)); return true; } catch (e) { if (/permission-denied/i.test(String(e))) return false; throw e; }
  };
  const canWrite = async (uid, coll, id, data) => {
    try { await setDoc(doc(authed(uid).firestore(), coll, id), data); return true; } catch (e) { if (/permission-denied/i.test(String(e))) return false; throw e; }
  };

  // paid-active keeps access
  assert.strictEqual(await canRead2('paid-active-client','proposedPlans','plan-paid-active-client'), true, 'paid-active can read own proposedPlan');
  assert.strictEqual(await canRead2('paid-active-client','clientFiles','file-paid-active-client'), true, 'paid-active can read own clientFile');
  // admin keeps access
  assert.strictEqual(await canRead2('admin-user','proposedPlans','plan-paid-active-client'), true, 'admin can read proposedPlan');
  assert.strictEqual(await canRead2('admin-user','clientFiles','file-paid-active-client'), true, 'admin can read clientFile');
  // These account types LOSE direct access compared to old owner-only rule; this is intentional (paid coaching features only).
  for (const u of ['paid-expired-client','paused-client','pending-client']) {
    assert.strictEqual(await canRead2(u,'proposedPlans','plan-'+u), false, u + ' must NOT read proposedPlan (paid-only now)');
    assert.strictEqual(await canRead2(u,'clientFiles','file-'+u), false, u + ' must NOT read clientFile (paid-only now)');
  }
  // Subscription status is the gate for paid content: "unapproved" here still
  // has subscriptionStatus == active, so it keeps access exactly as before.
  assert.strictEqual(await canRead2('unapproved-client','proposedPlans','plan-unapproved-client'), true, 'unapproved-client keeps proposedPlan access when subscriptionStatus is active');
  assert.strictEqual(await canRead2('unapproved-client','clientFiles','file-unapproved-client'), true, 'unapproved-client keeps clientFile access when subscriptionStatus is active');
  // but their own dailyLogs/progress reads remain unaffected by this rule change
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'dailyLogs', 'paid-expired-client_2026-01-01'), { userId: 'paid-expired-client', date: '2026-01-01' });
    await setDoc(doc(context.firestore(), 'dailyLogs', 'paused-client_2026-01-01'), { userId: 'paused-client', date: '2026-01-01' });
  });
  assert.strictEqual(await canRead2('paid-expired-client','dailyLogs','paid-expired-client_2026-01-01'), true, 'paid-expired can still read own dailyLog');
  assert.strictEqual(await canRead2('paused-client','dailyLogs','paused-client_2026-01-01'), true, 'paused can still read own dailyLog');
  // paid-expired/paused can still WRITE dailyLogs (not expired-free)
  assert.strictEqual(await canWrite('paid-expired-client','dailyLogs','paid-expired-client_2026-01-02',{ userId: 'paid-expired-client', date: '2026-01-02', waterMl: 1 }), true, 'paid-expired can still write dailyLog');
  assert.strictEqual(await canWrite('paused-client','dailyLogs','paused-client_2026-01-02',{ userId: 'paused-client', date: '2026-01-02', waterMl: 1 }), true, 'paused can still write dailyLog');

  // dailyLogs: expired-free can READ past log but cannot WRITE after free ended.
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), 'dailyLogs', freeExpiredUid + '_2026-01-01'), { userId: freeExpiredUid, date: '2026-01-01' });
  });
  const expiredLogRead = await getDoc(doc(authed(freeExpiredUid).firestore(), 'dailyLogs', freeExpiredUid + '_2026-01-01'));
  assert.strictEqual(expiredLogRead.exists(), true, 'Expired free user can read own past dailyLog');
  assert.strictEqual(await canWrite(freeExpiredUid,'dailyLogs', freeExpiredUid + '_2099-01-01', { userId: freeExpiredUid, date: '2099-01-01', waterMl: 1 }), false, 'Expired free user must not write dailyLog after free ended');
  // Active free can write while active.
  assert.strictEqual(await canWrite(freeActiveUid,'dailyLogs', freeActiveUid + '_2026-01-01', { userId: freeActiveUid, date: '2026-01-01', waterMl: 1 }), true, 'Active free user can write dailyLog');
  // Paid active can still write dailyLogs.
  assert.strictEqual(await canWrite('paid-active-client','dailyLogs', 'paid-active-client_2026-01-02', { userId: 'paid-active-client', date: '2026-01-02', waterMl: 1 }), true, 'Paid active can write dailyLog');

  console.log('ALL FIRESTORE RULES TESTS PASSED SUCCESSFULLY!');
} finally {
  await testEnv.cleanup();
}
