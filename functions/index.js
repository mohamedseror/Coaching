/**
 * Paymob payment backend & AI Nutrition Coach backend for Elevate with Malek.
 */

const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
const fetch = require('node-fetch');

if (!admin.apps.length) {
  admin.initializeApp();
}
const db = admin.firestore();

const PAYMOB_API_KEY = defineSecret('PAYMOB_API_KEY');
const PAYMOB_HMAC_SECRET = defineSecret('PAYMOB_HMAC_SECRET');
const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');

const INTEGRATION_ID = 5774756;
const IFRAME_ID = 1059813;

const PAYMOB_BASE = 'https://accept.paymob.com/api';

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

exports.createPaymobPayment = onCall({ secrets: [PAYMOB_API_KEY] }, async (request) => {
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
  return computed === receivedHmac;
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
          updatedAt: admin.firestore.FieldValue.serverTimestamp()
        });

        if (success) {
          const reservation = snapshot.data();
          if (reservation.userId) {
            await db.collection('users').doc(reservation.userId).update({
              subscriptionStatus: 'active',
              updatedAt: admin.firestore.FieldValue.serverTimestamp()
            });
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
const GEMINI_MODELS = ['gemini-2.0-flash', 'gemini-1.5-flash'];

exports.askAiCoach = onCall(
  {
    cors: ['https://coachmalek.mohamedredaa1999.workers.dev', 'http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:3000'],
    secrets: [GEMINI_API_KEY]
  },
  async (request) => {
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

    let apiKey = '';
    try {
      if (GEMINI_API_KEY && typeof GEMINI_API_KEY.value === 'function') {
        apiKey = GEMINI_API_KEY.value();
      }
    } catch (secretErr) {
      console.warn('Could not read GEMINI_API_KEY from secret manager:', secretErr?.message || secretErr);
    }
    if (!apiKey) {
      apiKey = process.env.GEMINI_API_KEY || '';
    }
    if (!apiKey) {
      throw new HttpsError('failed-precondition', 'AI Nutrition Coach key is not configured in Firebase Secret Manager or environment.');
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const aiUsageRef = db.collection('aiUsage').doc(userId);

    // Atomic transaction to enforce daily limit & rate limiting
    let usageResult;
    try {
      usageResult = await db.runTransaction(async (transaction) => {
        const docSnap = await transaction.get(aiUsageRef);
        let data = docSnap.exists ? docSnap.data() : null;

        let dailyLimit = data?.dailyLimit ?? DEFAULT_DAILY_LIMIT;
        let questionsUsed = data?.questionsUsed ?? 0;
        let date = data?.date ?? todayStr;
        let lastRequestTime = data?.lastRequestTime ?? 0;

        const now = Date.now();
        if (now - lastRequestTime < 3000) {
          return { allowed: false, reason: 'rate_limit', remaining: Math.max(0, dailyLimit - questionsUsed), dailyLimit, questionsUsed };
        }

        // Reset counter if a new day has arrived
        if (date !== todayStr) {
          date = todayStr;
          questionsUsed = 0;
        }

        if (questionsUsed >= dailyLimit) {
          const remaining = Math.max(0, dailyLimit - questionsUsed);
          return { allowed: false, reason: 'quota_exceeded', remaining, dailyLimit, questionsUsed };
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
            updatedAt: admin.firestore.FieldValue.serverTimestamp()
          },
          { merge: true }
        );

        return { allowed: true, remaining, dailyLimit, questionsUsed };
      });
    } catch (txErr) {
      console.error('AI usage transaction failed:', txErr);
      throw new HttpsError('internal', 'Failed to update AI usage limits.');
    }

    if (!usageResult.allowed) {
      if (usageResult.reason === 'rate_limit') {
        throw new HttpsError('resource-exhausted', 'Please wait a few seconds before asking another question.');
      }
      return {
        allowed: false,
        reply: "You've reached your daily AI question limit. Your questions will be available again tomorrow.",
        remaining: 0,
        dailyLimit: usageResult.dailyLimit
      };
    }

    // Fetch client's daily log and nutrition targets context
    let contextInfo = '';
    try {
      const todayStrContext = new Date().toISOString().split('T')[0];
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

    // Call recommended Gemini model REST endpoint
    const systemContext = `You are Coach Malek's AI Nutrition & Fitness Assistant for the 'Elevate with Malek' coaching platform. Provide encouraging, scientifically accurate, concise advice regarding nutrition, fitness, posture, and wellness. Keep responses focused and under 150 words. If the client asks for food substitution advice, use their current daily food log and active nutrition targets below to give personalized recommendations.

${contextInfo ? `[Client Current Context]\n${contextInfo}` : ''}`;

    let replyText = null;
    let lastGeminiErr = null;

    for (const modelName of GEMINI_MODELS) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${systemContext}\n\nClient Question: ${prompt}` }]
              }
            ]
          })
        });

        if (response.ok) {
          const resData = await response.json();
          replyText = resData?.candidates?.[0]?.content?.[0]?.text || resData?.candidates?.[0]?.content?.parts?.[0]?.text || null;
          if (replyText) break;
        } else {
          const errData = await response.json().catch(() => ({}));
          console.error(`Gemini API Error with model ${modelName}:`, JSON.stringify(errData));
          lastGeminiErr = errData?.error?.message || `HTTP ${response.status}`;
        }
      } catch (callErr) {
        console.error(`Error reaching Gemini API model ${modelName}:`, callErr);
        lastGeminiErr = callErr.message;
      }
    }

    if (!replyText) {
      throw new HttpsError('internal', lastGeminiErr || 'Failed to generate response from AI service.');
    }

    return {
      allowed: true,
      reply: replyText.trim(),
      remaining: usageResult.remaining,
      dailyLimit: usageResult.dailyLimit
    };
  }
);
