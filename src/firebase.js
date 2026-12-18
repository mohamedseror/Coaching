import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  RecaptchaVerifier,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  signOut
} from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  documentId,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from 'firebase/firestore';
import {
  getDownloadURL,
  listAll,
  getStorage,
  ref,
  uploadBytesResumable
} from 'firebase/storage';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const hasFirebaseConfig = Object.values(firebaseConfig).every(Boolean);

const app = hasFirebaseConfig ? initializeApp(firebaseConfig) : null;

// App Check: proves every Auth/Firestore call comes from the real app, which
// stops scripted account-spam bots that otherwise only need the public API key.
// Dormant until VITE_RECAPTCHA_SITE_KEY is provided (register the web app in
// Firebase Console -> App Check -> reCAPTCHA v3), then enforcement is switched
// on in the console. ReCaptchaV3Provider keeps this dependency-free.
const appCheckSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
const appCheck = app && appCheckSiteKey
  ? initializeAppCheck(app, {
      provider: new ReCaptchaV3Provider(appCheckSiteKey),
      isTokenAutoRefreshEnabled: true
    })
  : null;

const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const storage = app ? getStorage(app) : null;
const functions = app ? getFunctions(app) : null;
const googleProvider = new GoogleAuthProvider();

const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
// Local-dev only: point the SDK at Firebase emulators only when explicitly enabled
// AND running on a local hostname. Usage: set VITE_USE_FIREBASE_EMULATORS=true
// in .env.local (or shell) while on localhost and run the emulators. Never
// enabled on a deployed domain even if the env var is accidentally set.
if (app && import.meta.env.VITE_USE_FIREBASE_EMULATORS === 'true' && isLocalHost) {
  try {
    const { connectAuthEmulator } = await import('firebase/auth');
    const { connectFirestoreEmulator } = await import('firebase/firestore');
    const { connectFunctionsEmulator } = await import('firebase/functions');
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectFunctionsEmulator(functions, '127.0.0.1', 5001);
    // eslint-disable-next-line no-console
    console.info('[firebase] Using local emulators (auth:9099 firestore:8080 functions:5001)');
  } catch (e) {
    console.warn('[firebase] Failed to connect emulators:', e);
  }
}

async function createPaymobPayment(payload) {
  if (!functions) throw new Error('Firebase is not configured.');
  const callable = httpsCallable(functions, 'createPaymobPayment');
  const result = await callable(payload);
  return result.data;
}

async function askAiCoach(payload) {
  if (!functions) throw new Error('Firebase functions are not configured.');
  const callable = httpsCallable(functions, 'askAiCoach');
  const result = await callable(payload);
  return result.data;
}

async function startFreeWeek() {
  if (!functions) throw new Error('Firebase functions are not configured.');
  const callable = httpsCallable(functions, 'startFreeWeek');
  const result = await callable({});
  return result.data;
}

async function parseMealPlan(payload) {
  if (!functions) throw new Error('Firebase functions are not configured.');
  const callable = httpsCallable(functions, 'parseMealPlan');
  const result = await callable(payload);
  return result.data;
}

const ensureFirebase = () => {
  if (!app) {
    throw new Error('Firebase is not configured. Copy .env.example to .env.local and add your project keys.');
  }
};

export {
  RecaptchaVerifier,
  addDoc,
  appCheck,
  askAiCoach,
  auth,
  collection,
  createPaymobPayment,
  createUserWithEmailAndPassword,
  db,
  deleteDoc,
  documentId,
  doc,
  ensureFirebase,
  functions,
  getDoc,
  getDocs,
  getDownloadURL,
  googleProvider,
  hasFirebaseConfig,
  increment,
  limit,
  listAll,
  onAuthStateChanged,
  onSnapshot,
  orderBy,
  parseMealPlan,
  query,
  ref,
  sendEmailVerification,
  sendPasswordResetEmail,
  serverTimestamp,
  setDoc,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  startFreeWeek,
  storage,
  updateDoc,
  updateProfile,
  uploadBytesResumable,
  where
};
