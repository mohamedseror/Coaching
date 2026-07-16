import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  auth,
  createUserWithEmailAndPassword,
  db,
  doc,
  getDoc,
  googleProvider,
  hasFirebaseConfig,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  serverTimestamp,
  setDoc,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from '../firebase';

const AuthContext = createContext(null);

const adminEmail = import.meta.env.VITE_ADMIN_EMAIL;

async function ensureUserProfile(firebaseUser, displayName) {
  if (!db || !firebaseUser) return null;
  if (import.meta.env.DEV || true) {
    console.log('[Elevate debug] signed-in email:', JSON.stringify(firebaseUser.email));
    console.log('[Elevate debug] configured admin email:', JSON.stringify(adminEmail));
    console.log('[Elevate debug] match:', firebaseUser.email === adminEmail);
  }
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snapshot = await getDoc(userRef);
  const baseProfile = {
    email: firebaseUser.email,
    displayName: displayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Client',
    photoURL: firebaseUser.photoURL || '',
    role: firebaseUser.email === adminEmail ? 'admin' : 'client',
    subscriptionStatus: firebaseUser.email === adminEmail ? 'active' : 'pending',
    packageId: 'momentum',
    updatedAt: serverTimestamp()
  };

  if (!snapshot.exists()) {
    await setDoc(userRef, { ...baseProfile, createdAt: serverTimestamp() });
    return baseProfile;
  }

  const existing = snapshot.data();
  const role = firebaseUser.email === adminEmail ? 'admin' : existing.role || 'client';
  const merged = { ...existing, ...baseProfile, role, subscriptionStatus: existing.subscriptionStatus || baseProfile.subscriptionStatus };
  await setDoc(userRef, merged, { merge: true });
  return merged;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(hasFirebaseConfig);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      return undefined;
    }

    return onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthError('');
      if (firebaseUser) {
        try {
          const profileData = await ensureUserProfile(firebaseUser);
          setProfile(profileData);
        } catch (error) {
          setAuthError(error.message);
        }
      } else {
        setProfile(null);
      }
      setLoading(false);
    });
  }, []);

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      authError,
      configured: hasFirebaseConfig,
      isAdmin: profile?.role === 'admin',
      hasActiveSubscription: profile?.subscriptionStatus === 'active',
      async login(email, password) {
        setAuthError('');
        const credentials = await signInWithEmailAndPassword(auth, email, password);
        return credentials.user;
      },
      async signup(name, email, password) {
        setAuthError('');
        const credentials = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(credentials.user, { displayName: name });
        try {
          await sendEmailVerification(credentials.user);
        } catch (err) {
          // Non-fatal: account is still created even if the verification email fails to send.
        }
        const profileData = await ensureUserProfile(credentials.user, name);
        setProfile(profileData);
        return credentials.user;
      },
      async resendVerification() {
        if (auth?.currentUser) {
          await sendEmailVerification(auth.currentUser);
        }
      },

     async resetPassword(email) {
        await sendPasswordResetEmail(auth, email);
      },

      async loginWithGoogle() {
        setAuthError('');
        const credentials = await signInWithPopup(auth, googleProvider);
        const profileData = await ensureUserProfile(credentials.user);
        setProfile(profileData);
        return credentials.user;
      },
      async logout() {
        await signOut(auth);
      }
    }),
    [authError, loading, profile, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
