/**
 * Paymob payment backend & AI Nutrition Coach backend for Elevate with Malek.
 */

const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { onDocumentCreated } = require('firebase-functions/v2/firestore');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
const fetch = require('node-fetch');
const freeTier = require('./lib/freeTier');
const { FieldValue } = require('firebase-admin/firestore');

if (!admin.apps.length) {
  admin.initializeApp();
}
const db = admin.firestore();

// Emulator-only test hook: mock Gemini replies only when the Functions
// emulator is actually running AND MOCK_GEMINI=1 is explicitly set. Never
// active in a deployed function even if the env var leaks into config.
const USE_MOCK_GEMINI = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.MOCK_GEMINI === '1';

const PAYMOB_API_KEY = defineSecret('PAYMOB_API_KEY');
const PAYMOB_HMAC_SECRET = defineSecret('PAYMOB_HMAC_SECRET');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const INTEGRATION_ID = 5774756;
const IFRAME_ID = 1059813;

const PAYMOB_BASE = 'https://accept.paymob.com/api';

const ALLOWED_ORIGINS = [
  // Production host plus every Wrangler version-preview host
  // (2042a813-coachmalek...workers.dev), which would otherwise fail CORS
  // when testing a preview before promoting it.
  /^https:\/\/[a-z0-9-]+\.mohamedredaa1999\.workers\.dev$/,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000'
];

// --- Step 1-3 of Paymob's classic "Accept" flow ---
async function createPaymobIframeUrl({ amountCents, merchantOrderId, name, email, phone }, apiKey) {
  const authRes = await fetch(`${PAYMOB_BASE}/auth/tokens`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: apiKey })
  });
  const authData = await authRes.json();
  if (!authData.token) throw new HttpsError('internal', 'Paymob authentication failed.');

  const orderRes = await fetch(`${PAYMOB_BASE}/ecommerce/orders`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: authData.token,
      delivery_needed: false,
      amount_cents: amountCents,
      currency: 'EGP',
      merchant_order_id: merchantOrderId,
      items: []
    })
  });
  const orderData = await orderRes.json();
  if (!orderData.id) throw new HttpsError('internal', 'Paymob order creation failed.');

  const [firstName, ...rest] = (name || 'Client').split(' ');
  const lastName = rest.join(' ') || 'Coaching';

  const keyRes = await fetch(`${PAYMOB_BASE}/acceptance/payment_keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      auth_token: authData.token,
      amount_cents: amountCents,
      expiration: 3600,
      order_id: orderData.id,
      billing_data: {
        apartment: 'NA',
        email: email || 'client@example.com',
        floor: 'NA',
        first_name: firstName,
        street: 'NA',
        building: 'NA',
        phone_number: phone || '01000000000',
        shipping_method: 'NA',
        postal_code: 'NA',
        city: 'Cairo',
        country: 'EG',
        last_name: lastName,
        state: 'NA'
      },
      currency: 'EGP',
      integration_id: INTEGRATION_ID
    })
  });
  const keyData = await keyRes.json();
  if (!keyData.token) throw new HttpsError('internal', 'Paymob payment key request failed.');

  return `https://accept.paymob.com/api/acceptance/iframes/${IFRAME_ID}?payment_token=${keyData.token}`;
}

exports.createPaymobPayment = onCall({ cors: ALLOWED_ORIGINS, secrets: [PAYMOB_API_KEY] }, async (request) => {
  // Payments are only ever started from the logged-in checkout.
  // Without this, anyone on the internet could mint Paymob orders.
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'You must be logged in to start a payment.');
  }
  const { amountEgp, packageId, name, email, phone, reservationId } = request.data || {};
  if (!amountEgp || amountEgp <= 0) {
    throw new HttpsError('invalid-argument', 'A valid amount is required.');
  }

  const merchantOrderId = `${reservationId || Date.now()}-${packageId || 'package'}`;
  const iframeUrl = await createPaymobIframeUrl(
    {
      amountCents: Math.round(amountEgp * 100),
      merchantOrderId,
      name,
      email,
      phone
    },
    PAYMOB_API_KEY.value()
  );

  return { iframeUrl, merchantOrderId };
});

/**
 * Free week — self-serve, once per account, never for admins or anyone who
 * ever had a paid subscription. The whole eligibility decision is re-evaluated
 * inside a Firestore transaction, so rapid double-clicks and concurrent calls
 * cannot grant two weeks or overwrite an existing one.
 *
 * Deliberately does NOT touch the paid subscription, approval, package or
 * purchase fields: the paid flow stays exactly as it was.
 */
const ADMIN_EMAILS = new Set([
  'mohamedredaa1999@gmail.com',
  'malekanss924@gmail.com'
]);

const START_FREE_WEEK_ERRORS = {
  no_profile: ['not-found', 'Please refresh and try again.'],
  admin: ['permission-denied', 'Admin accounts cannot start a free week.'],
  already_used: ['failed-precondition', 'This account has already used its free week.'],
  paid_history: ['failed-precondition', 'This account has had a paid subscription, so the free week is not available.'],
  already_active: ['failed-precondition', 'Your subscription is already active.']
};

exports.startFreeWeek = onCall({ cors: ALLOWED_ORIGINS }, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'You must be logged in to start your free week.');
  }

  const token = request.auth.token || {};
  const signInProvider = token.firebase && token.firebase.sign_in_provider;
  const verifiedEmail = token.email_verified === true;
  const verifiedPhone = signInProvider === 'phone' || Boolean(token.phone_number);
  if (!verifiedEmail && !verifiedPhone) {
    throw new HttpsError('failed-precondition', 'Please verify your identity (email verification or phone sign-in) before starting your free week.');
  }

  const uid = request.auth.uid;
  const userRef = db.collection('users').doc(uid);
  const tokenEmail = typeof token.email === 'string' ? token.email.trim().toLowerCase() : '';

  const fields = await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(userRef);
    if (!snap.exists) {
      throw new HttpsError('not-found', 'Please refresh and try again.');
    }
    const data = snap.data() || {};
    const contactPhone = String(data.contactPhone || data.phone || '').trim();
    if (contactPhone.replace(/\D/g, '').length < 8) {
      throw new HttpsError('failed-precondition', 'A phone number is required before starting the free week.');
    }
    const decision = freeTier.canStartFreeWeek({
      ...data,
      // Refuse allowlisted admin emails too, even if a doc was flipped to client.
      role: data.role === 'admin' || ADMIN_EMAILS.has(tokenEmail) ? 'admin' : data.role
    });
    if (!decision.ok) {
      const [code, message] = START_FREE_WEEK_ERRORS[decision.reason]
        || ['failed-precondition', 'The free week is not available for this account.'];
      throw new HttpsError(code, message);
    }

    const next = freeTier.buildFreeWeekFields(Date.now());
    // Admin SDK writes bypass client rules; a contended transaction re-runs
    // this decision, so a second call sees the fields and is refused.
    transaction.update(userRef, {
      ...next,
      updatedAt: FieldValue.serverTimestamp()
    });
    return next;
  });

  return {
    ok: true,
    plan: fields.plan,
    freeStartedAt: fields.freeStartedAt.toISOString(),
    freeEndsAt: fields.freeEndsAt.toISOString(),
    freeDays: freeTier.FREE_WEEK_DAYS
  };
});

const HMAC_FIELDS = [
  'amount_cents',
  'created_at',
  'currency',
  'error_occured',
  'has_parent_transaction',
  'id',
  'integration_id',
  'is_3d_secure',
  'is_auction',
  'is_capture',
  'is_refunded',
  'is_standalone_payment',
  'is_voided',
  'order.id',
  'owner',
  'pending',
  'source_data.pan',
  'source_data.sub_type',
  'source_data.type',
  'success'
];

function getField(obj, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), obj);
}

function verifyPaymobHmac(obj, receivedHmac, secret) {
  const concatenated = HMAC_FIELDS.map((field) => {
    const value = getField(obj, field);
    return value === undefined || value === null ? '' : String(value);
  }).join('');
  const computed = crypto.createHmac('sha512', secret).update(concatenated).digest('hex');
  if (typeof receivedHmac !== 'string' || receivedHmac.length !== computed.length) return false;
  return crypto.timingSafeEqual(Buffer.from(computed, 'utf8'), Buffer.from(receivedHmac, 'utf8'));
}

exports.paymobWebhook = onRequest({ secrets: [PAYMOB_HMAC_SECRET] }, async (req, res) => {
  try {
    const receivedHmac = req.query.hmac;
    const obj = req.body.obj || req.body;

    const isValid = verifyPaymobHmac(obj, receivedHmac, PAYMOB_HMAC_SECRET.value());
    if (!isValid) {
      console.warn('Paymob webhook: HMAC verification failed. Ignoring.');
      res.status(401).send('Invalid signature');
      return;
    }

    const success = obj.success === true || obj.success === 'true';
    const merchantOrderId = obj.order?.merchant_order_id || '';
    const [reservationId] = String(merchantOrderId).split('-');

    if (reservationId) {
      const reservationRef = db.collection('checkoutReservations').doc(reservationId);
      const snapshot = await reservationRef.get();
      if (snapshot.exists) {
        await reservationRef.update({
          status: success ? 'confirmed' : 'payment_failed',
          paymobTransactionId: obj.id || null,
          updatedAt: FieldValue.serverTimestamp()
        });

        if (success) {
          const reservation = snapshot.data();
          if (reservation.userId) {
            const userRef = db.collection('users').doc(reservation.userId);
            const userSnap = await userRef.get();
            const userData = userSnap.exists ? userSnap.data() : {};
            const confirmedAt = FieldValue.serverTimestamp();
            const userUpdates = {
              subscriptionStatus: 'active',
              // Payment approval implies account approval (single-step flow stays working).
              accountApproved: true,
              // An active paid subscription always wins over a free week. A
              // client who buys during an active free week gets full access
              // immediately; no free timestamp is rewritten.
              plan: 'paid',
              confirmedAt,
              updatedAt: confirmedAt
            };

            // A webhook can be the first thing to approve a payment. Seed the
            // paid period from the reservation + canonical package so the
            // expiry sweep has something to act on. Never overwrite a record
            // that an admin already confirmed with real purchase data.
            if (!userData.purchaseSnapshot && !userData.purchasedAt) {
              const packageId = reservation.packageId || reservation.pricingSnapshot?.packageId || null;
              let packageData = {};
              if (packageId) {
                const packageSnap = await db.collection('packages').doc(packageId).get();
                if (packageSnap.exists) packageData = packageSnap.data() || {};
              }
              const reservationSnapshot = asRecord(reservation.pricingSnapshot) || {};
              const snapshotDuration = Number(reservationSnapshot.durationMonths);
              const packageDuration = Number(packageData.durationMonths);
              const durationMonths = snapshotDuration > 0 ? snapshotDuration : packageDuration > 0 ? packageDuration : null;
              const seededSnapshot = {
                ...reservationSnapshot,
                packageId,
                packageName: reservationSnapshot.packageName || packageData.name || packageId,
                durationMonths,
                // The paid period starts at payment approval, not reservation creation.
                subscriptionDate: confirmedAt
              };
              userUpdates.purchaseSnapshot = seededSnapshot;
              userUpdates.purchasedPackageId = packageId;
              userUpdates.purchasedPackageName = seededSnapshot.packageName;
              userUpdates.purchasedPackageDurationMonths = durationMonths;
              userUpdates.purchasedAt = confirmedAt;
            }
            await userRef.update(userUpdates);
          }
        }
      }
    }

    res.status(200).send('OK');
  } catch (err) {
    console.error('Paymob webhook error:', err);
    res.status(500).send('Webhook processing error');
  }
});

/**
 * AI Nutrition Coach Cloud Function with Atomic Usage Limits & Rate Controls
 */
const DEFAULT_DAILY_LIMIT = 10;
const GEMINI_MODEL = 'gemini-3.6-flash';
const CHAT_HISTORY_DAYS = 2;
const CHAT_HISTORY_MAX_MESSAGES = 20;
const CHAT_HISTORY_READ_LIMIT = 40;
const LEGACY_MIGRATION_LIMIT = 50;

function formatLocalDate(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Shared Gemini caller: primary model first, then verified-available
// fallbacks (gemini-3.5-flash, gemini-3.5-flash-lite), with a 2s pause
// between attempts. Throws the last error if every model fails.
async function generateWithFallback(apiKey, buildBody, logLabel) {
  const modelsToTry = GEMINI_MODEL === 'gemini-3.5-flash-lite'
    ? [GEMINI_MODEL]
    : [GEMINI_MODEL, 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
  let lastError = null;
  for (let attempt = 0; attempt < modelsToTry.length; attempt += 1) {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelsToTry[attempt]}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody())
      });
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        const err = new Error(errData?.error?.message || 'Failed to reach AI service.');
        err.status = response.status;
        throw err;
      }
      return await response.json();
    } catch (err) {
      lastError = err;
      const retryable = err?.status === 503 || err?.status === 429 || (err?.status >= 500 && err?.status < 600);
      console.warn(`${logLabel} model ${modelsToTry[attempt]} failed (attempt ${attempt + 1}):`, err?.message);
      if (!retryable || attempt === modelsToTry.length - 1) break;
      await new Promise((resolve) => {
        setTimeout(resolve, 2000);
      });
    }
  }
  throw lastError;
}

/**
 * One-time lazy migration of pre-conversation chat messages, then a fresh chat.
 * Messages stored before conversations existed have no chatId; they are grouped
 * once into a "Previous chats" conversation (bounded batch) so they stay visible,
 * while the current prompt always starts a clean new conversation.
 */
async function ensureChatForNewMessage(userId, prompt) {
  const title = prompt.length > 40 ? `${prompt.slice(0, 40)}…` : prompt;
  try {
    const userRef = db.collection('users').doc(userId);
    const userSnap = await userRef.get();
    if (!userSnap.exists || !userSnap.data()?.aiChatMigrated) {
      const legacySnap = await db.collection('aiChatMessages')
        .where('userId', '==', userId)
        .orderBy('createdAt', 'desc')
        .limit(LEGACY_MIGRATION_LIMIT)
        .get();
      const legacyDocs = legacySnap.docs.filter((d) => !d.data()?.chatId);
      if (legacyDocs.length > 0) {
        const legacyRef = await db.collection('aiChats').add({
          userId,
          title: 'Previous chats',
          messageCount: legacyDocs.length,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp()
        });
        const batch = db.batch();
        legacyDocs.forEach((d) => {
          batch.update(d.ref, { chatId: legacyRef.id });
        });
        batch.set(userRef, { aiChatMigrated: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        await batch.commit();
      } else if (userSnap.exists) {
        await userRef.set({ aiChatMigrated: true, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      }
    }
  } catch (err) {
    console.warn('AI chat legacy migration skipped:', err);
  }

  const chatRef = await db.collection('aiChats').add({
    userId,
    title,
    messageCount: 0,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  });
  return chatRef.id;
}

exports.askAiCoach = onCall({ cors: ALLOWED_ORIGINS, secrets: [GEMINI_API_KEY] }, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'You must be logged in to ask the AI coach.');
  }

  const userId = request.auth.uid;
  const prompt = String(request.data?.prompt || '').trim();

  if (!prompt) {
    throw new HttpsError('invalid-argument', 'Prompt cannot be empty.');
  }
  if (prompt.length > 500) {
    throw new HttpsError('invalid-argument', 'Prompt exceeds the maximum allowed length of 500 characters.');
  }

  const apiKey = (typeof GEMINI_API_KEY.value === 'function' ? GEMINI_API_KEY.value() : '') || process.env.GEMINI_API_KEY || '';
  if (!apiKey && !USE_MOCK_GEMINI) {
    throw new HttpsError('failed-precondition', 'AI Service is not currently configured.');
  }

  const todayStr = formatLocalDate();
  const aiUsageRef = db.collection('aiUsage').doc(userId);
  const profileRef = db.collection('users').doc(userId);

  // Atomic transaction to enforce access, daily limit & rate limiting.
  // The profile is read in the same transaction as the usage counter, so an
  // expiry or a payment confirmation cannot race past the decision.
  const usageResult = await db.runTransaction(async (transaction) => {
    const [docSnap, profileSnap] = await Promise.all([
      transaction.get(aiUsageRef),
      transaction.get(profileRef)
    ]);
    let data = docSnap.exists ? docSnap.data() : null;
    const profile = profileSnap.exists ? profileSnap.data() : null;
    const now = Date.now();

    // Free-week expiry is server-time based: no cron, no client-controlled date.
    if (freeTier.getAccessState(profile, now) === 'free_expired') {
      throw new HttpsError('permission-denied', 'Your free week has ended. Subscribe to continue using the AI coach.');
    }

    // Per-client override first, then the admin-configured global default
    // (systemSettings/aiConfig), then the hardcoded fallback. Active free
    // accounts are then capped to one message/day (mirrored in access.js).
    let configuredLimit = data?.dailyLimit;
    if (configuredLimit == null) {
      try {
        const globalSnap = await transaction.get(db.collection('systemSettings').doc('aiConfig'));
        const globalVal = Number(globalSnap.exists ? globalSnap.data()?.globalDailyLimit : NaN);
        if (Number.isFinite(globalVal) && globalVal > 0) {
          configuredLimit = Math.min(100, Math.max(1, Math.round(globalVal)));
        }
      } catch {
        // Fall through to the hardcoded default.
      }
    }
    configuredLimit = configuredLimit ?? DEFAULT_DAILY_LIMIT;
    const dailyLimit = freeTier.resolveAiDailyLimit(profile, configuredLimit, now);
    let questionsUsed = data?.questionsUsed ?? 0;
    let date = data?.date ?? todayStr;
    let lastRequestTime = data?.lastRequestTime ?? 0;

    if (now - lastRequestTime < 3000) {
      throw new HttpsError('resource-exhausted', 'Please wait a few seconds before asking another question.');
    }

    // Reset counter if a new day has arrived
    if (date !== todayStr) {
      date = todayStr;
      questionsUsed = 0;
    }

    if (questionsUsed >= dailyLimit) {
      const remaining = Math.max(0, dailyLimit - questionsUsed);
      return { allowed: false, remaining, dailyLimit, questionsUsed };
    }

    questionsUsed += 1;
    const remaining = Math.max(0, dailyLimit - questionsUsed);

    transaction.set(
      aiUsageRef,
      {
        userId,
        date: todayStr,
        questionsUsed,
        dailyLimit,
        lastRequestTime: now,
        updatedAt: FieldValue.serverTimestamp()
      },
      { merge: true }
    );

    return { allowed: true, remaining, dailyLimit, questionsUsed };
  });

  if (!usageResult.allowed) {
    return {
      allowed: false,
      reply: "You've reached your daily AI question limit. Your questions will be available again tomorrow.",
      remaining: 0,
      dailyLimit: usageResult.dailyLimit
    };
  }

  // Resolve the conversation: reuse the client's chat only when it exists and belongs to them.
  // Otherwise lazily migrate pre-conversation messages once, then start a fresh chat.
  let chatId = typeof request.data?.chatId === 'string' ? request.data.chatId.trim().slice(0, 128) : '';
  if (chatId) {
    try {
      const chatSnap = await db.collection('aiChats').doc(chatId).get();
      if (!chatSnap.exists || chatSnap.data()?.userId !== userId) {
        chatId = '';
      }
    } catch (err) {
      console.warn('Could not verify AI chat ownership:', err);
      chatId = '';
    }
  }
  if (!chatId) {
    chatId = await ensureChatForNewMessage(userId, prompt);
  }

  // Emulator-only mock: allows live callable tests without hitting Gemini.
  if (USE_MOCK_GEMINI) {
    const mockReply = 'MOCK_AI_REPLY: ' + prompt.slice(0, 60);
    try {
      const batch = db.batch();
      const now = FieldValue.serverTimestamp();
      const userMsgRef = db.collection('aiChatMessages').doc();
      batch.set(userMsgRef, { userId, chatId, role: 'user', content: prompt, createdAt: now });
      const assistantMsgRef = db.collection('aiChatMessages').doc();
      batch.set(assistantMsgRef, { userId, chatId, role: 'assistant', content: mockReply, createdAt: now });
      batch.set(db.collection('aiChats').doc(chatId), { messageCount: FieldValue.increment(2), updatedAt: now }, { merge: true });
      await batch.commit();
    } catch (e) { console.warn('Mock AI message store failed:', e); }
    return { allowed: true, reply: mockReply, remaining: usageResult.remaining, dailyLimit: usageResult.dailyLimit, chatId };
  }

  // Fetch client's daily log and nutrition targets context
  let contextInfo = '';
  try {
    const todayStrContext = formatLocalDate();
    const logDocId = `${userId}_${todayStrContext}`;
    const [logSnap, planSnap] = await Promise.all([
      db.collection('dailyLogs').doc(logDocId).get(),
      db.collection('nutritionPlans').doc(userId).get()
    ]);

    if (planSnap.exists) {
      const planData = planSnap.data();
      contextInfo += `Active Nutrition Targets: ${planData.body || 'Not specified'}\n`;
    }

    if (logSnap.exists) {
      const logData = logSnap.data();
      contextInfo += `Today's Food Log (${todayStrContext}): Water Intake: ${logData.waterIntakeLiters || 0}L (Goal: ${logData.waterGoalLiters || 3}L). `;
      if (logData.totals) {
        contextInfo += `Totals - Planned Cals: ${logData.totals.plannedCalories || 0}, Actual Cals: ${logData.totals.actualCalories || 0}, Planned Protein: ${logData.totals.plannedProtein || 0}g, Actual Protein: ${logData.totals.actualProtein || 0}g, Adherence: ${logData.totals.adherencePercentage || 0}%. `;
      }
      if (Array.isArray(logData.meals) && logData.meals.length > 0) {
        contextInfo += `Logged Meals: ` + logData.meals.map((m) => `${m.mealName || 'Meal'} (Status: ${m.status || 'as_planned'}, Planned: "${m.planned || ''}", Actual: "${m.actual || ''}")`).join('; ') + '.\n';
      }
    }
  } catch (err) {
    console.warn('Could not fetch user nutrition context for AI coach:', err);
  }

  // Fetch recent conversation history for the CURRENT chat only
  // (latest 2 days, most recent first then chronological, capped)
  let historyContents = [];
  try {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (CHAT_HISTORY_DAYS - 1));
    const cutoffStr = formatLocalDate(cutoff);
    const historySnap = await db.collection('aiChatMessages')
      .where('chatId', '==', chatId)
      .orderBy('createdAt', 'desc')
      .limit(CHAT_HISTORY_READ_LIMIT)
      .get();
    historyContents = historySnap.docs
      .map((d) => d.data())
      .filter((m) => m && m.userId === userId && (m.role === 'user' || m.role === 'assistant') && typeof m.text === 'string' && m.text && (m.date || '') >= cutoffStr)
      .reverse()
      .slice(-CHAT_HISTORY_MAX_MESSAGES)
      .map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.text }]
      }));
  } catch (err) {
    console.warn('Could not fetch chat history for AI coach:', err);
  }

  // Persist the client's message before calling Gemini (ordering: user message first)
  try {
    await db.collection('aiChatMessages').add({
      userId,
      chatId,
      date: todayStr,
      role: 'user',
      text: prompt,
      createdAt: FieldValue.serverTimestamp()
    });
  } catch (err) {
    console.warn('Could not persist user chat message:', err);
  }

  // System behavior: answer the actual message, use client data only when relevant, stay in scope.
  const systemContext = `You are Coach Malek's AI Nutrition & Fitness Assistant for the 'Elevate with Malek' coaching platform. Reply in the same language the client uses (Arabic or English). Keep responses encouraging, scientifically accurate, concise, and under 150 words.

Behavior rules:
- Answer the client's actual message. Do NOT open with an automatic daily progress summary. A greeting like "Hi" gets a brief friendly greeting back, nothing more.
- Use the client's Daily Loops, nutrition, and progress data below ONLY when it is relevant to the question (for example: what they ate today, calories or protein remaining, meal suggestions to complete their targets, or analyzing a day they describe).
- Only answer questions about: nutrition, meals, calories, protein, water, training and workouts, Daily Loops, progress, physical assessment, or how to use the coaching website and its features. For anything else, politely decline and say the AI Coach is focused on the client's coaching, nutrition, training, progress, and website assistance.

${contextInfo ? `[Client Current Context — reference only when relevant]\n${contextInfo}` : '[No client context available]'}`;

  try {
    const resData = await generateWithFallback(apiKey, () => ({
      systemInstruction: {
        parts: [{ text: systemContext }]
      },
      contents: [
        ...historyContents,
        {
          role: 'user',
          parts: [{ text: prompt }]
        }
      ]
    }), 'askAiCoach');
    const replyText = resData?.candidates?.[0]?.content?.parts?.[0]?.text || "I'm sorry, I couldn't generate a response right now.";

    // Persist the assistant reply and bump the conversation (best effort)
    try {
      const batch = db.batch();
      batch.set(db.collection('aiChatMessages').doc(), {
        userId,
        chatId,
        date: todayStr,
        role: 'assistant',
        text: replyText.trim(),
        createdAt: FieldValue.serverTimestamp()
      });
      batch.update(db.collection('aiChats').doc(chatId), {
        messageCount: admin.firestore.FieldValue.increment(2),
        updatedAt: FieldValue.serverTimestamp()
      });
      await batch.commit();
    } catch (err) {
      console.warn('Could not persist assistant chat message:', err);
    }

    return {
      allowed: true,
      reply: replyText.trim(),
      remaining: usageResult.remaining,
      dailyLimit: usageResult.dailyLimit,
      chatId
    };
  } catch (error) {
    console.error('Error invoking Gemini:', error);
    throw new HttpsError('internal', error.message || 'Error processing AI request.');
  }
});

/**
 * Reservation spam policer (abuse guard).
 * The app blocks repeat submissions client-side (one pending review at a
 * time), but rules intentionally allow any signed-in user to create pending
 * reservations. This backend policer enforces the same limit server-side:
 * beyond MAX_PENDING_RESERVATIONS pendings per user, the newest extras are
 * deleted along with their auto-created admin notifications (payment_<id>).
 * Legit flows are untouched: rejected/confirmed docs don't count, and the
 * oldest pending (the real request) is always kept. Single-field query only,
 * so no composite index is required.
 */
const MAX_PENDING_RESERVATIONS = 1;

exports.policeReservations = onDocumentCreated(
  { region: 'us-central1', document: 'checkoutReservations/{reservationId}' },
  async (event) => {
  const snap = event.data;
  if (!snap) return;
  const data = snap.data() || {};
  if (data.status !== 'pending' || !data.userId) return;
  try {
    const userDocs = await db.collection('checkoutReservations').where('userId', '==', data.userId).get();
    const pendings = userDocs.docs
      .filter((d) => (d.data() || {}).status === 'pending')
      .map((d) => ({ ref: d.ref, at: d.createTime.toMillis() }))
      .sort((a, b) => a.at - b.at);
    if (pendings.length <= MAX_PENDING_RESERVATIONS) return;
    const extras = pendings.slice(MAX_PENDING_RESERVATIONS);
    const batch = db.batch();
    extras.forEach(({ ref }) => {
      batch.delete(ref);
      batch.delete(db.collection('notifications').doc(`payment_${ref.id}`));
    });
    await batch.commit();
    console.warn(`policeReservations: removed ${extras.length} excess pending reservation(s) for user ${data.userId}.`);
  } catch (err) {
    console.error('policeReservations failed:', err);
  }
});

/**
 * Subscription period helpers. Mirrored from src/lib/subscription.js — keep
 * the month math in sync so the admin UI, client gate and both schedulers
 * resolve exactly the same end date.
 */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function subscriptionMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value.toMillis === 'function') {
    try {
      const time = value.toMillis();
      return Number.isFinite(time) ? time : null;
    } catch {
      return null;
    }
  }
  if (typeof value.seconds === 'number') return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function addUtcMonths(ms, months) {
  const count = Math.round(Number(months));
  if (!Number.isFinite(count) || count <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  target.setUTCHours(date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds());
  return target.getTime();
}

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

/** Direct fields first, then the canonical snapshot, then the newest history entry. */
function getSubscriptionPeriod(data) {
  const snapshot = asRecord(data?.purchaseSnapshot);
  const history = Array.isArray(data?.purchaseHistory) ? data.purchaseHistory : [];
  let lastPurchase = null;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = asRecord(history[index]);
    if (entry) {
      lastPurchase = entry;
      break;
    }
  }
  const directStart = subscriptionMillis(data?.purchasedAt);
  const startMs = directStart
    ?? subscriptionMillis(data?.subscriptionStartDate)
    ?? subscriptionMillis(snapshot?.subscriptionDate)
    ?? subscriptionMillis(lastPurchase?.subscriptionDate)
    ?? null;
  const months = [data?.purchasedPackageDurationMonths, snapshot?.durationMonths, lastPurchase?.durationMonths]
    .map((value) => Number(value))
    .find((value) => Number.isFinite(value) && value > 0) ?? null;
  const endMs = startMs != null && months != null ? addUtcMonths(startMs, months) : null;
  return { startMs, durationMonths: months, endMs };
}

/**
 * Fixed IDs make both subscription notices idempotent: a replayed scheduler
 * run or a reactivation with the same end date can never create duplicates.
 */
async function createSystemNotification(id, payload) {
  try {
    await db.collection('notifications').doc(id).create({
      ...payload,
      createdBy: 'system',
      read: false,
      readBy: [],
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    return true;
  } catch (err) {
    if (err?.code === 6) return false; // ALREADY_EXISTS
    console.warn(`createSystemNotification(${id}) failed:`, err?.message || err);
    return false;
  }
}

/**
 * Subscription expiry sweep (hourly, Africa/Cairo).
 * Flips paid periods that ran past their end date to 'expired'. Firestore
 * rules lock expired accounts out of gated content (they require
 * subscriptionStatus == 'active'). Free-week accounts keep subscriptionStatus
 * == 'pending' and are never selected, so no free account is counted as a paid
 * expiry. Accounts with no usable duration data are logged instead of silently
 * skipped forever.
 */
exports.expireSubscriptions = onSchedule(
  { schedule: '0 * * * *', timeZone: 'Africa/Cairo' },
  async () => {
    const snap = await db.collection('users').where('subscriptionStatus', '==', 'active').get();
    const now = Date.now();
    let checked = 0;
    let expired = 0;
    let skipped = 0;
    let ops = 0;
    let batch = db.batch();
    const commitBatch = async () => {
      if (ops > 0) {
        await batch.commit();
        batch = db.batch();
        ops = 0;
      }
    };
    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      checked += 1;
      if (data.role === 'admin') continue;
      const { endMs } = getSubscriptionPeriod(data);
      if (endMs == null) {
        skipped += 1;
        console.warn(`expireSubscriptions: no usable subscription period for ${docSnap.id}`);
        continue;
      }
      if (now < endMs) continue;
      batch.update(docSnap.ref, {
        subscriptionStatus: 'expired',
        subscriptionEndedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp()
      });
      ops += 1;
      expired += 1;
      const endDay = new Date(endMs).toISOString().slice(0, 10);
      await createSystemNotification(`sub_expired_${docSnap.id}_${endDay}`, {
        type: 'subscription',
        title: 'Subscription ended · انتهى الاشتراك',
        body: 'Your coaching period has ended. Renew from your dashboard to continue. · خلصت مدة اشتراكك. جدد من لوحة التحكم عشان تكمل.',
        recipientType: 'client',
        recipientId: docSnap.id,
        priority: 'high',
        actionType: 'nav_tab',
        actionTarget: 'overview'
      });
      if (ops >= 400) await commitBatch();
    }
    await commitBatch();
    console.log(`expireSubscriptions: checked ${checked}, expired ${expired}, skipped ${skipped}`);
  }
);

/**
 * Last-week renewal reminder (daily 09:00 Africa/Cairo).
 * Notifies each active client once for a given subscription end date when
 * that date is within the next 7 days. A renewal that moves the end date
 * forward produces a new notification ID, so the new period gets its own
 * reminder without duplicating the old one. Free accounts stay 'pending' and
 * are not queried here, so they never receive paid renewal reminders.
 */
exports.renewalReminders = onSchedule(
  { schedule: '0 9 * * *', timeZone: 'Africa/Cairo' },
  async () => {
    const snap = await db.collection('users').where('subscriptionStatus', '==', 'active').get();
    const now = Date.now();
    const horizon = now + 7 * MS_PER_DAY;
    let checked = 0;
    let reminded = 0;
    let skipped = 0;
    for (const docSnap of snap.docs) {
      const data = docSnap.data() || {};
      checked += 1;
      if (data.role === 'admin') continue;
      const { endMs } = getSubscriptionPeriod(data);
      if (endMs == null) {
        skipped += 1;
        continue;
      }
      if (endMs <= now || endMs > horizon) continue;
      const daysLeft = Math.ceil((endMs - now) / MS_PER_DAY);
      const endDay = new Date(endMs).toISOString().slice(0, 10);
      const created = await createSystemNotification(`sub_renewal_${docSnap.id}_${endDay}`, {
        type: 'subscription',
        title: 'Your subscription ends soon · اشتراكك هيخلص قريب',
        body: `Your coaching period ends in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}. Renew now to keep your access. · اشتراكك هيخلص بعد ${daysLeft} ${daysLeft === 1 ? 'يوم' : 'أيام'}. جدد دلوقتي عشان تكمل.`,
        recipientType: 'client',
        recipientId: docSnap.id,
        priority: 'high',
        actionType: 'nav_tab',
        actionTarget: 'overview'
      });
      if (created) reminded += 1;
    }
    console.log(`renewalReminders: checked ${checked}, reminded ${reminded}, skipped ${skipped}`);
  }
);

/**
 * AI meal-plan parser for coaches (Admin only).
 * Turns pasted free-text (Arabic or English) into structured meals + items.
 * Never writes to Firestore — the admin reviews the result before saving.
 */
const PARSE_MAX_CHARS = 6000;
const PARSE_DAILY_LIMIT = 50;
const PARSE_MIN_GAP_MS = 10000;

const PARSE_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    meals: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          type: { type: 'STRING', enum: ['meal', 'drink'] },
          notes: { type: 'STRING' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                quantity: { type: 'STRING' },
                unit: { type: 'STRING' },
                calories: { type: 'NUMBER' },
                protein: { type: 'NUMBER' },
                carbs: { type: 'NUMBER' },
                fats: { type: 'NUMBER' },
                estimated: { type: 'BOOLEAN' }
              },
              required: ['name']
            }
          }
        },
        required: ['title', 'items']
      }
    }
  }
};

const PARSE_SYSTEM_PROMPT = `You parse a coach's meal plan (Arabic or English free text, often Egyptian food) into structured meals for the 'Elevate with Malek' coaching app. Reply with JSON ONLY, matching the requested schema — no markdown, no extra text.

Rules:
- Keep the meal order from the text. One entry per distinct food or drink — never merge a whole meal into a single item.
- Meal titles in the same language as the input (e.g. الفطار، الغدا، العشا، سناك). Drinks (juice, shakes, مشروبات) get type "drink", everything else "meal".
- quantity/unit stay as short strings in the input language (e.g. quantity "2", unit "بيضة مسلوقة" or quantity "100", unit "جم").
- When the text states numbers, use them exactly and set estimated=false.
- When numbers are missing, estimate calories/protein/carbs/fats from your nutrition knowledge (Egyptian and Arab foods included) and set estimated=true.
- Number handling (critical — follow exactly):
  * Map Arabic labels exactly: سعرة/سعرات/سعرات حرارية/كالوري → calories, بروتين → protein, كربوهيدرات/كارب → carbs, دهون/دهون → fats.
  * Copy each stated number into its mapped field with no changes. Example: "* 3 بيضات: 216 سعرة، 19 جم بروتين، 1 جم كربوهيدرات، 14 جم دهون" becomes {"name":"3 بيضات","quantity":"","unit":"","calories":216,"protein":19,"carbs":1,"fats":14,"estimated":false}.
  * Output numbers as plain JSON numbers only (216, not "216 سعرة").
- Ignore summary lines such as إجمالي الفطار / إجمالي الغداء / إجمالي اليوم — they are totals, never items.
- All numbers must be finite and >= 0. Never invent meals or items not mentioned in the text.
- Maximum 8 meals and 14 items per meal. Skip empty or unclear lines quietly.`;

const ITEMS_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      items: PARSE_RESPONSE_SCHEMA.properties.meals.items.properties.items.items
    }
  }
};

const ITEMS_SYSTEM_PROMPT = `You parse a single meal's items (Arabic or English free text, often Egyptian food) into a flat items list for the 'Elevate with Malek' coaching app. Reply with JSON ONLY, matching the requested schema — no markdown, no extra text.

Rules:
- One entry per distinct food or drink mentioned — never merge everything into a single item.
- quantity/unit stay as short strings in the input language (e.g. quantity "2", unit "بيضة مسلوقة" or quantity "100", unit "جم").
- When the text states numbers, use them exactly and set estimated=false.
- When numbers are missing, estimate calories/protein/carbs/fats from your nutrition knowledge (Egyptian and Arab foods included) and set estimated=true.
- All numbers must be finite and >= 0. Never invent items not mentioned in the text.
- Maximum 14 items. Skip empty or unclear lines quietly.`;

// Tolerant number parser: the model sometimes returns values with units
// ("216 سعرة") or Arabic-Indic digits ("٢١٦"). Strict Number() would zero them.
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function looseNum(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value >= 0 ? Math.round(value * 10) / 10 : 0;
  }
  let s = String(value ?? '').trim();
  if (!s) return 0;
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC_DIGITS.indexOf(d)));
  s = s.replace(/٫/g, '.');
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2');
  s = s.replace(/,/g, '.');
  const match = s.match(/\d+(?:\.\d+)?/);
  if (!match) return 0;
  const n = Number(match[0]);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
}

function sanitizeParsedItems(rawItems, max = 14) {
  const num = looseNum;
  const str = (value, limit) => String(value ?? '').trim().slice(0, limit);
  return (Array.isArray(rawItems) ? rawItems.slice(0, max) : [])
    .map((item) => ({
      name: str(item?.name, 80),
      quantity: str(item?.quantity, 20),
      unit: str(item?.unit, 20),
      calories: num(item?.calories),
      protein: num(item?.protein),
      carbs: num(item?.carbs),
      fats: num(item?.fats),
      estimated: item?.estimated !== false
    }))
    .filter((item) => item.name);
}

function sanitizeParsedMeals(raw) {
  const str = (value, max) => String(value ?? '').trim().slice(0, max);
  const meals = Array.isArray(raw?.meals) ? raw.meals.slice(0, 8) : [];
  return meals
    .map((meal) => ({
      title: str(meal?.title, 60) || 'Meal',
      type: meal?.type === 'drink' ? 'drink' : 'meal',
      notes: str(meal?.notes, 200),
      items: sanitizeParsedItems(meal?.items)
    }))
    .filter((meal) => meal.items.length > 0);
}

exports.parseMealPlan = onCall({ cors: ALLOWED_ORIGINS, secrets: [GEMINI_API_KEY] }, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError('unauthenticated', 'You must be logged in.');
  }
  try {
    const callerSnap = await db.collection('users').doc(request.auth.uid).get();
    if (callerSnap.data()?.role !== 'admin') {
      throw new HttpsError('permission-denied', 'Admin access only.');
    }
  } catch (err) {
    if (err instanceof HttpsError) throw err;
    throw new HttpsError('internal', 'Could not verify admin access.');
  }

  const text = String(request.data?.text || '').trim();
  if (!text) {
    throw new HttpsError('invalid-argument', 'Text cannot be empty.');
  }
  if (text.length > PARSE_MAX_CHARS) {
    throw new HttpsError('invalid-argument', `Text exceeds the maximum of ${PARSE_MAX_CHARS} characters.`);
  }

  const apiKey = (typeof GEMINI_API_KEY.value === 'function' ? GEMINI_API_KEY.value() : '') || process.env.GEMINI_API_KEY || '';
  if (!apiKey) {
    throw new HttpsError('failed-precondition', 'AI Service is not currently configured.');
  }

  const todayStr = formatLocalDate();
  const usageRef = db.collection('aiParseUsage').doc(request.auth.uid);
  await db.runTransaction(async (transaction) => {
    const snap = await transaction.get(usageRef);
    const data = snap.exists ? snap.data() : null;
    let date = data?.date ?? todayStr;
    let used = data?.used ?? 0;
    const last = data?.lastRequestTime ?? 0;
    if (Date.now() - last < PARSE_MIN_GAP_MS) {
      throw new HttpsError('resource-exhausted', 'Please wait a few seconds and try again.');
    }
    if (date !== todayStr) {
      date = todayStr;
      used = 0;
    }
    if (used >= PARSE_DAILY_LIMIT) {
      throw new HttpsError('resource-exhausted', 'Daily AI parse limit reached.');
    }
    transaction.set(usageRef, {
      userId: request.auth.uid,
      date: todayStr,
      used: used + 1,
      lastRequestTime: Date.now(),
      updatedAt: FieldValue.serverTimestamp()
    }, { merge: true });
  });

  const itemsMode = request.data?.mode === 'items';

  let rawText = '';
  try {
    const resData = await generateWithFallback(apiKey, () => ({
      systemInstruction: { parts: [{ text: itemsMode ? ITEMS_SYSTEM_PROMPT : PARSE_SYSTEM_PROMPT }] },
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema: itemsMode ? ITEMS_RESPONSE_SCHEMA : PARSE_RESPONSE_SCHEMA,
        temperature: 0.2,
        maxOutputTokens: 4096
      },
      contents: [{ role: 'user', parts: [{ text }] }]
    }), 'parseMealPlan');
    rawText = String(resData?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  } catch {
    throw new HttpsError('internal', 'AI is busy right now (high demand). Please try again in a moment.');
  }

  try {
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      console.error('Gemini parse returned non-JSON:', rawText.slice(0, 500));
      throw new HttpsError('internal', 'AI returned an unreadable plan. Try shorter, clearer text.');
    }
    if (itemsMode) {
      const items = sanitizeParsedItems(parsed?.items);
      if (items.length === 0) {
        throw new HttpsError('not-found', 'AI could not find any items in this text.');
      }
      return { items };
    }
    const meals = sanitizeParsedMeals(parsed);
    if (meals.length === 0) {
      throw new HttpsError('not-found', 'AI could not find any meals in this text.');
    }
    return { meals };
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error('Error parsing meal plan:', error);
    throw new HttpsError('internal', error.message || 'Error parsing meal plan.');
  }
});



