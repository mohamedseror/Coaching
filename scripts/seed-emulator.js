/**
 * Idempotent LOCAL-ONLY seed for Firebase Auth + Firestore emulators.
 *
 * Safety: refuses to run unless FIRESTORE_EMULATOR_HOST and
 * FIREBASE_AUTH_EMULATOR_HOST are explicitly set to localhost/127.0.0.1.
 * It never defaults to the real project id.
 *
 * Usage (with emulators running):
 *   $env:FIRESTORE_EMULATOR_HOST='127.0.0.1:8080'
 *   $env:FIREBASE_AUTH_EMULATOR_HOST='127.0.0.1:9099'
 *   $env:SEED_PROJECT='coaching-c1e3e'   # emulator project namespace only
 *   node scripts/seed-emulator.js
 *
 * Creates the 5 test accounts (password Passw0rd!, emailVerified: true) plus
 * packages, CMS/settings docs, 3 videos (2 free previews + 1 paid-only), a
 * nutrition plan, coach files and a paid-active daily log.
 */

import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const require = createRequire(import.meta.url);

function requireLocalEmulatorHost(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `[seed-emulator] Refusing to run: ${name} is not set. ` +
        'Set it to a local emulator host (localhost or 127.0.0.1) before seeding.'
    );
  }

  let host = value.trim();
  // Accept host:port or URL forms like http://127.0.0.1:8080.
  try {
    if (host.includes('://')) host = new URL(host).hostname;
    else host = host.split(':')[0];
  } catch {
    // Fall back to the raw value check below.
  }

  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '::1';
  if (!isLocal) {
    throw new Error(
      `[seed-emulator] Refusing to run: ${name}="${value}" is not a local emulator host. ` +
        'Only localhost / 127.0.0.1 are allowed.'
    );
  }

  return value;
}

requireLocalEmulatorHost('FIRESTORE_EMULATOR_HOST');
requireLocalEmulatorHost('FIREBASE_AUTH_EMULATOR_HOST');

const projectId = process.env.SEED_PROJECT;
if (!projectId) {
  throw new Error(
    '[seed-emulator] Refusing to run: SEED_PROJECT is not set. ' +
      'Pass the emulator project id explicitly (e.g. SEED_PROJECT=coaching-c1e3e). ' +
      'This script never defaults to the real project id.'
  );
}

const admin = require(resolve(__dirname, '..', 'functions', 'node_modules', 'firebase-admin'));

if (!admin.apps.length) {
  admin.initializeApp({ projectId });
}

const db = admin.firestore();
const auth = admin.auth();
const { Timestamp } = admin.firestore;

const PASSWORD = 'Passw0rd!';
const now = Date.now();
const DAY = 24 * 60 * 60 * 1000;
const dateAt = (offsetDays) => new Date(now + offsetDays * DAY);

function localDateString(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const isoLocalDate = localDateString();
const todayTimestamp = Timestamp.fromDate(new Date(now));

const baseProfile = {
  emailVerified: true,
  onboardingCompleted: true,
  assessmentCompleted: true,
  packageId: 'momentum',
  gender: 'm',
  age: 30,
  height: 175,
  weight: 82,
  targetWeight: 75,
  mainGoal: 'fat_loss',
  activityLevel: 1.375
};

const accounts = [
  {
    uid: 'free-active',
    email: 'freeactive@test.local',
    profile: {
      ...baseProfile,
      role: 'client',
      plan: 'free',
      subscriptionStatus: 'pending',
      accountApproved: false,
      freeStartedAt: dateAt(-2),
      freeEndsAt: dateAt(5)
    }
  },
  {
    uid: 'free-expired',
    email: 'freeexpired@test.local',
    profile: {
      ...baseProfile,
      role: 'client',
      plan: 'free',
      subscriptionStatus: 'pending',
      accountApproved: false,
      freeStartedAt: dateAt(-10),
      freeEndsAt: dateAt(-1)
    }
  },
  {
    uid: 'paid-active',
    email: 'paidactive@test.local',
    profile: {
      ...baseProfile,
      role: 'client',
      plan: 'paid',
      subscriptionStatus: 'active',
      accountApproved: true,
      purchasedAt: dateAt(-5),
      purchasedPackageId: 'momentum',
      purchasedPackageName: 'Momentum',
      purchasedPackageDurationMonths: 1,
      purchaseSnapshot: {
        packageId: 'momentum',
        packageName: 'Momentum',
        durationMonths: 1,
        paidPrice: 200,
        subscriptionDate: dateAt(-5)
      }
    }
  },
  {
    uid: 'paid-expired',
    email: 'paidexpired@test.local',
    profile: {
      ...baseProfile,
      role: 'client',
      plan: 'paid',
      subscriptionStatus: 'expired',
      accountApproved: true,
      purchasedAt: dateAt(-40),
      purchasedPackageId: 'momentum',
      purchasedPackageName: 'Momentum',
      purchasedPackageDurationMonths: 1,
      purchaseSnapshot: {
        packageId: 'momentum',
        packageName: 'Momentum',
        durationMonths: 1,
        paidPrice: 200,
        subscriptionDate: dateAt(-40)
      }
    }
  },
  {
    uid: 'admin-user',
    email: 'admin@test.local',
    profile: {
      ...baseProfile,
      role: 'admin',
      plan: 'paid',
      subscriptionStatus: 'active',
      accountApproved: true
    }
  }
];

async function upsertAuthUser(account) {
  const payload = {
    email: account.email,
    password: PASSWORD,
    emailVerified: true,
    displayName: account.uid
  };
  try {
    await auth.getUser(account.uid);
    await auth.updateUser(account.uid, payload);
  } catch (err) {
    if (err?.code !== 'auth/user-not-found') {
      // A previous seed may have created the email under another uid in a
      // dirty emulator; surface the error rather than silently skipping.
      throw err;
    }
    await auth.createUser({ uid: account.uid, ...payload });
  }
}

async function seed() {
  console.log(`Seeding emulators (project: ${projectId})...`);

  for (const account of accounts) {
    await upsertAuthUser(account);
    await db.doc(`users/${account.uid}`).set(
      {
        ...account.profile,
        email: account.email,
        displayName: account.uid,
        updatedAt: Timestamp.fromDate(new Date(now))
      },
      { merge: true }
    );
  }

  const packages = [
    { id: 'foundation', name: 'Foundation', price: 100, durationMonths: 1, active: true },
    { id: 'momentum', name: 'Momentum', price: 200, durationMonths: 1, active: true },
    { id: 'ascension', name: 'Ascension', price: 300, durationMonths: 1, active: true }
  ];
  for (const pkg of packages) {
    await db.doc(`packages/${pkg.id}`).set({ ...pkg, updatedAt: Timestamp.fromDate(new Date(now)) }, { merge: true });
  }

  await db.doc('websiteCMS/main').set({ siteName: 'Elevate with Malek' }, { merge: true });
  await db.doc('systemSettings/aiConfig').set({ dailyLimit: 10, globalDailyLimit: 10, updatedAt: Timestamp.fromDate(new Date(now)) }, { merge: true });

  // Exactly 3 videos: 2 free previews + 1 paid-only.
  const videos = [
    {
      id: 'video-preview-1',
      title: 'Preview Lesson 1 - Squat Basics',
      category: 'Legs',
      duration: '6 min',
      freePreview: true,
      assignToAll: true,
      url: 'https://example.com/preview-1.mp4'
    },
    {
      id: 'video-preview-2',
      title: 'Preview Lesson 2 - Push-Up Form',
      category: 'Chest',
      duration: '5 min',
      freePreview: true,
      assignToAll: true,
      url: 'https://example.com/preview-2.mp4'
    },
    {
      id: 'video-locked-1',
      title: 'Paid Lesson - Full Body Strength',
      category: 'Strength',
      duration: '12 min',
      freePreview: false,
      assignToAll: true,
      url: 'https://example.com/locked-1.mp4'
    }
  ];
  for (const video of videos) {
    const { id, ...data } = video;
    await db.doc(`videos/${id}`).set(
      { ...data, createdAt: Timestamp.fromDate(new Date(now)), updatedAt: Timestamp.fromDate(new Date(now)) },
      { merge: true }
    );
  }
  // Remove old seed ids from earlier temporary seed scripts so only 3 remain.
  for (const legacyId of ['preview-1', 'locked-1']) {
    try {
      await db.doc(`videos/${legacyId}`).delete();
    } catch {
      // Ignore missing documents.
    }
  }

  const nutritionPlan = {
    body: 'Coach-assigned plan: 3 balanced meals per day, 2.5-3L water, protein with every meal.',
    meals: [
      {
        id: 'breakfast',
        title: 'Breakfast',
        type: 'meal',
        notes: 'Protein first',
        items: [
          { name: 'Eggs', quantity: 3, unit: 'pcs', calories: 210, protein: 18, carbs: 1, fats: 15 },
          { name: 'Oats', quantity: 60, unit: 'g', calories: 230, protein: 8, carbs: 40, fats: 4 }
        ]
      },
      {
        id: 'lunch',
        title: 'Lunch',
        type: 'meal',
        notes: '',
        items: [
          { name: 'Chicken breast', quantity: 180, unit: 'g', calories: 300, protein: 56, carbs: 0, fats: 7 },
          { name: 'Rice', quantity: 150, unit: 'g', calories: 195, protein: 4, carbs: 43, fats: 0 }
        ]
      }
    ],
    updatedAt: Timestamp.fromDate(new Date(now))
  };

  // Seed plans/files for paid-active (and free-active, so upgrading unlocks data).
  for (const uid of ['paid-active', 'free-active']) {
    await db.doc(`nutritionPlans/${uid}`).set(nutritionPlan, { merge: true });
  }

  const coachFile = {
    title: 'Coach Welcome Guide',
    description: 'How to follow your plan and log your week.',
    kind: 'pdf',
    fileName: 'welcome-guide.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 102400,
    url: 'https://example.com/coach-welcome-guide.pdf',
    resourceType: 'auto',
    createdBy: 'admin-user',
    createdAt: Timestamp.fromDate(new Date(now)),
    updatedAt: Timestamp.fromDate(new Date(now))
  };
  await db.doc('clientFiles/coach-file-paid-active').set({ ...coachFile, clientId: 'paid-active' }, { merge: true });
  await db.doc('clientFiles/coach-file-free-active').set({ ...coachFile, clientId: 'free-active' }, { merge: true });

  // Daily log for paid-active (today's date -> id `${uid}_${date}`).
  await db.doc(`dailyLogs/paid-active_${isoLocalDate}`).set(
    {
      userId: 'paid-active',
      date: isoLocalDate,
      waterCups: 8,
      waterIntakeLiters: 2,
      waterGoalLiters: 3,
      completedItems: [],
      consumed: { calories: 1820, protein: 140, carbs: 180, fats: 55, waterCups: 8 },
      targetsSnapshot: { calories: 2100, protein: 150, waterCups: 12 },
      morningWeight: 81.5,
      sleepHours: 7,
      cardioMins: 25,
      workoutDone: true,
      workoutNotes: 'Completed full-body session',
      notes: 'Feeling good',
      totals: {
        plannedCalories: 2100,
        actualCalories: 1820,
        plannedProtein: 150,
        actualProtein: 140,
        actualFat: 55,
        actualCarbs: 180,
        adherencePercentage: 87
      },
      createdAt: todayTimestamp,
      updatedAt: todayTimestamp
    },
    { merge: true }
  );

  // Sanity-check counts from the emulator.
  const [usersSnap, videosSnap, plansSnap, filesSnap, logsSnap] = await Promise.all([
    db.collection('users').get(),
    db.collection('videos').get(),
    db.collection('nutritionPlans').get(),
    db.collection('clientFiles').get(),
    db.collection('dailyLogs').get()
  ]);
  const previewCount = videosSnap.docs.filter((d) => d.data().freePreview === true).length;
  console.log(
    `Seeded: ${accounts.length} accounts, ${usersSnap.size} users, ${videosSnap.size} videos (${previewCount} free previews), ` +
      `${plansSnap.size} nutrition plans, ${filesSnap.size} client files, ${logsSnap.size} daily logs (today: ${isoLocalDate}).`
  );
  console.log(`Login password for all test accounts: ${PASSWORD}`);
}

await seed();
