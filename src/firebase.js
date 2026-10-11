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
const auth = app ? getAuth(app) : null;
const db = app ? getFirestore(app) : null;
const storage = app ? getStorage(app) : null;
const functions = app ? getFunctions(app) : null;
const googleProvider = new GoogleAuthProvider();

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
  storage,
  updateDoc,
  updateProfile,
  uploadBytesResumable,
  where
};
