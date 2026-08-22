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
import { createNotification } from '../hooks/useNotifications';

const AuthContext = createContext(null);

const adminEmail = import.meta.env.VITE_ADMIN_EMAIL;
const normalizedAdminEmail = adminEmail?.trim().toLowerCase();

const isAdminEmail = (email) => Boolean(normalizedAdminEmail && email?.trim().toLowerCase() === normalizedAdminEmail);

async function ensureUserProfile(firebaseUser, displayName) {
  if (!db || !firebaseUser) return null;
  const userRef = doc(db, 'users', firebaseUser.uid);
  const snapshot = await getDoc(userRef);
  const adminAccount = isAdminEmail(firebaseUser.email);
  const baseProfile = {
    email: firebaseUser.email,
    displayName: displayName || firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Client',
    photoURL: firebaseUser.photoURL || '',
    role: adminAccount ? 'admin' : 'client',
    subscriptionStatus: adminAccount ? 'active' : 'pending',
    packageId: 'momentum',
    updatedAt: serverTimestamp()
  };

  if (!snapshot.exists()) {
    await setDoc(userRef, { ...baseProfile, createdAt: serverTimestamp() });
    if (!adminAccount) {
      await createNotification({
        id: `new_client_${firebaseUser.uid}`,
        type: 'new_client',
        title: 'New Client Registered',
        body: `${baseProfile.displayName} (${firebaseUser.email}) created a new account.`,
        recipientType: 'admin',
        actionType: 'nav_tab',
        actionTarget: 'clients',
        createdBy: firebaseUser.uid
      });
    }
    return baseProfile;
  }

  const existing = snapshot.data();
  const role = adminAccount ? 'admin' : existing.role || 'client';
  const merged = {
    ...existing,
    ...baseProfile,
    role,
    subscriptionStatus: existing.subscriptionStatus || baseProfile.subscriptionStatus,
    packageId: existing.packageId || baseProfile.packageId
  };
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

  const refreshProfile = async () => {
    if (!auth?.currentUser || !db) return null;
    const userRef = doc(db, 'users', auth.currentUser.uid);
    const snapshot = await getDoc(userRef);
    if (snapshot.exists()) {
      const data = snapshot.data();
      setProfile(data);
      return data;
    }
    return null;
  };

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      authError,
      configured: hasFirebaseConfig,
      isAdmin: profile?.role === 'admin',
      hasActiveSubscription: profile?.subscriptionStatus === 'active',
      refreshProfile,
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
        } catch {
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
