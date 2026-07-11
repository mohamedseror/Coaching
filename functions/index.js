/**
 * Paymob payment backend for Elevate with Malek.
 *
 * Two functions:
 *  - createPaymobPayment: called from the website when a client wants to pay.
 *    Talks to Paymob (auth -> order -> payment key) and returns an iframe URL.
 *  - paymobWebhook: Paymob calls this automatically after a payment succeeds
 *    or fails. We verify it really came from Paymob (HMAC check) before
 *    trusting it, then update Firestore so the client's account activates.
 *
 * Secrets (PAYMOB_API_KEY, PAYMOB_HMAC_SECRET) are read from Firebase's
 * secret manager, never hardcoded here. Set them with:
 *   firebase functions:secrets:set PAYMOB_API_KEY
 *   firebase functions:secrets:set PAYMOB_HMAC_SECRET
 */

const { onCall, onRequest, HttpsError } = require('firebase-functions/v2/https');
const { defineSecret } = require('firebase-functions/params');
const admin = require('firebase-admin');
const crypto = require('crypto');
const fetch = require('node-fetch');

admin.initializeApp();
const db = admin.firestore();

const PAYMOB_API_KEY = defineSecret('PAYMOB_API_KEY');
const PAYMOB_HMAC_SECRET = defineSecret('PAYMOB_HMAC_SECRET');

const INTEGRATION_ID = 5774756;
const IFRAME_ID = 1059813;

const PAYMOB_BASE = 'https://accept.paymob.com/api';

// --- Step 1-3 of Paymob's classic "Accept" flow: auth -> order -> payment key ---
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

// --- Verify Paymob's "Transaction Processed Callback" really came from Paymob ---
// Field order is fixed by Paymob's documentation - do not reorder.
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
