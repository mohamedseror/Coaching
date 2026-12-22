/**
 * End-to-end emulator regression test for the assessment -> Free Week flow.
 *
 * Runs against the local Auth + Firestore + Functions emulators and mirrors the
 * exact writes performed by AuthProvider.ensureUserProfile, Dashboard's
 * assessment save, App.activateFreeWeek, and startFreeWeek callable.
 *
 * Usage (with emulators running on 9099 / 8080 / 5001 for coaching-c1e3e):
 *   node scripts/test-profile-assessment-flow.js
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signInWithEmailAndPassword
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { hasCompletedProfileAssessment, hasContactPhone, isFreeWeekActive } from '../src/lib/access.js';

const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');

const PROJECT_ID = process.env.GCLOUD_PROJECT || 'coaching-c1e3e';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
if (!admin.apps.length) admin.initializeApp({ projectId: PROJECT_ID });

const firebaseConfig = {
  apiKey: 'fake-api-key',
  authDomain: `${PROJECT_ID}.firebaseapp.com`,
  projectId: PROJECT_ID,
  appId: '1:1234567890:web:test'
};
const app = initializeApp(firebaseConfig, `assessment-flow-${Date.now()}`);
const auth = getAuth(app);
const db = getFirestore(app);
const functions = getFunctions(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);
connectFunctionsEmulator(functions, '127.0.0.1', 5001);

const ASSESSMENT_UPDATES = {
  onboardingCompleted: true,
  displayName: 'Ahmed Omar',
  contactPhone: '+201234567890',
  gender: 'm',
  age: 28,
  height: 178,
  weight: 88,
  targetWeight: 78,
  activityLevel: 1.375,
  mainGoal: 'lose_fat',
  calculatedTdee: 2450,
  targetCaloriesMin: 1900,
  targetCaloriesMax: 2000,
  targetProteinMin: 140,
  targetProteinMax: 172,
  postureConditions: ['normal'],
  assessmentFrontPhoto: 'https://res.cloudinary.com/dok1rwvjy/image/upload/front.jpg',
  assessmentSidePhoto: 'https://res.cloudinary.com/dok1rwvjy/image/upload/side.jpg',
  updatedAt: serverTimestamp()
};

// Mirrors AuthProvider.ensureUserProfile (without leaking assessment fields).
async function ensureUserProfile(firebaseUser, displayName, contactPhone = '') {
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snapshot = await getDoc(userRef);
  const baseProfile = {
    email: firebaseUser.email,
    displayName: displayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Client',
    photoURL: firebaseUser.photoURL || '',
    role: 'client',
    subscriptionStatus: 'pending',
    accountApproved: false,
    packageId: 'momentum',
    updatedAt: serverTimestamp()
  };
  if (!snapshot.exists()) {
    await setDoc(userRef, {
      ...baseProfile,
      contactPhone: String(contactPhone || firebaseUser.phoneNumber || '').trim(),
      createdAt: serverTimestamp()
    });
    return baseProfile;
  }
  const existing = snapshot.data();
  const role = 'client';
  const resolvedDisplayName = existing.displayName || baseProfile.displayName;
  const subscriptionStatus = existing.subscriptionStatus || baseProfile.subscriptionStatus;
  const accountApproved = existing.accountApproved ?? (existing.subscriptionStatus === 'active' ? true : baseProfile.accountApproved);
  const packageId = existing.packageId !== undefined ? existing.packageId : baseProfile.packageId;
  const photoURL = firebaseUser.photoURL || existing.photoURL || '';
  const resolvedContactPhone = String(contactPhone || firebaseUser.phoneNumber || existing.contactPhone || '').trim();
  const merged = {
    ...existing,
    ...baseProfile,
    role,
    displayName: resolvedDisplayName,
    subscriptionStatus,
    accountApproved,
    packageId,
    photoURL,
    contactPhone: resolvedContactPhone
  };
  const needsWrite =
    existing.role !== role ||
    existing.displayName !== resolvedDisplayName ||
    existing.subscriptionStatus !== subscriptionStatus ||
    existing.accountApproved !== accountApproved ||
    existing.packageId !== packageId ||
    (existing.photoURL || '') !== photoURL ||
    existing.email !== baseProfile.email ||
    (existing.contactPhone || '') !== resolvedContactPhone;
  if (needsWrite) {
    await setDoc(userRef, { ...merged, updatedAt: serverTimestamp() }, { merge: true });
  }
  return merged;
}

async function readProfile(uid) {
  const snap = await getDoc(doc(db, 'users', uid));
  assert.equal(snap.exists(), true, `users/${uid} must exist`);
  return snap.data();
}

async function main() {
  console.log('Testing assessment -> Free Week flow against local emulators...');

  // --- Case 1: email signup (unverified) -> assessment -> verify -> free week ---
  const email = `assessment-${Date.now()}@test.local`;
  const credentials = await createUserWithEmailAndPassword(auth, email, 'Passw0rd!');
  const user = credentials.user;
  const uid = user.uid;

  let profile = await ensureUserProfile(user, 'Ahmed Omar');
  assert.equal(hasCompletedProfileAssessment(profile), false, 'new signup must need assessment');
  assert.equal(hasContactPhone(profile), false, 'new signup must need phone in assessment');

  // Assessment save (Dashboard onComplete) — client rules must allow all fields.
  await setDoc(doc(db, 'users', uid), ASSESSMENT_UPDATES, { merge: true });
  profile = await readProfile(uid);
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment fields must persist');
  assert.equal(hasContactPhone(profile), true, 'contactPhone must persist');

  // Auth state refresh (page reload / token refresh) must NOT re-run assessment.
  profile = await ensureUserProfile(user);
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment survives auth refresh');
  assert.equal(hasContactPhone(profile), true, 'phone survives auth refresh');
  assert.equal(profile.displayName, 'Ahmed Omar', 'assessment name survives auth refresh');

  // Re-login from a fresh session.
  await signInWithEmailAndPassword(auth, email, 'Passw0rd!');
  profile = await ensureUserProfile(auth.currentUser);
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment survives re-login');
  assert.equal(hasContactPhone(profile), true, 'phone survives re-login');

  // Unverified email must still be refused by startFreeWeek (no free fields).
  const startFreeWeek = httpsCallable(functions, 'startFreeWeek');
  await assert.rejects(
    startFreeWeek({}),
    (error) => {
      assert.equal(error.code, 'functions/failed-precondition');
      assert.match(error.message, /verify your identity/i);
      return true;
    },
    'unverified email must be refused'
  );
  profile = await readProfile(uid);
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment is intact after refused activation');

  // Verify the email, then activate; assessment must not be needed again.
  await admin.auth().updateUser(uid, { emailVerified: true });
  await auth.currentUser.getIdToken(true);
  const result = await startFreeWeek({});
  assert.equal(result.data.ok, true);
  assert.equal(result.data.freeDays, 7);
  profile = await readProfile(uid);
  assert.equal(isFreeWeekActive(profile), true, 'free week must be active');
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment survives startFreeWeek');
  assert.equal(hasContactPhone(profile), true, 'phone survives startFreeWeek');

  // Repeated auth refresh after activation must keep free fields + assessment.
  profile = await ensureUserProfile(auth.currentUser);
  assert.equal(isFreeWeekActive(profile), true, 'free week survives auth refresh');
  assert.equal(hasCompletedProfileAssessment(profile), true, 'assessment survives post-activation refresh');
  assert.equal(hasContactPhone(profile), true, 'phone survives post-activation refresh');
  assert.equal(profile.packageId, null, 'free week must not regain the Momentum package placeholder');

  // A second auth refresh must remain a read-only no-op for the free package
  // field; this is the exact regression that used to reopen the wizard.
  profile = await ensureUserProfile(auth.currentUser);
  assert.equal(profile.packageId, null, 'repeated auth refresh must preserve packageId: null');

  // Second activation attempt must be rejected (one free week only).
  await assert.rejects(startFreeWeek({}), /already used/i, 'free week is one-time only');

  console.log('ALL PROFILE ASSESSMENT FLOW TESTS PASSED SUCCESSFULLY! ✅');
}

main().catch((error) => {
  console.error('PROFILE ASSESSMENT FLOW TEST FAILED:', error);
  process.exitCode = 1;
}).finally(async () => {
  await auth.signOut().catch(() => {});
  process.exit(process.exitCode || 0);
});
