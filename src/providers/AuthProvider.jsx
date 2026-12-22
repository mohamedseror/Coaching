import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  RecaptchaVerifier,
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
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updateProfile
} from '../firebase';
import { createNotification } from '../hooks/useNotifications';

const AuthContext = createContext(null);

const adminEmailRaw = import.meta.env.VITE_ADMIN_EMAIL || '';
// Supports one or several comma-separated admin emails.
const normalizedAdminEmails = new Set(
  String(adminEmailRaw)
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)
);
// Hardcoded fallback to ensure admins can always access
['mohamedredaa1999@gmail.com', 'malekanss924@gmail.com'].forEach((email) => {
  normalizedAdminEmails.add(email.toLowerCase());
});

const isAdminEmail = (email) => {
  const normalized = email?.trim().toLowerCase();
  return Boolean(normalized && normalizedAdminEmails.has(normalized));
};

async function ensureUserProfile(firebaseUser, displayName, contactPhone = '') {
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
    accountApproved: adminAccount ? true : false,
    packageId: 'momentum',
    updatedAt: serverTimestamp()
  };

  if (!snapshot.exists()) {
    await setDoc(userRef, { ...baseProfile, contactPhone: String(contactPhone || firebaseUser.phoneNumber || '').trim(), createdAt: serverTimestamp() });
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
  // Defense in depth: only allowlisted emails can ever hold the admin role.
  // Any planted 'admin' value on a non-admin *email* account is reset on every
  // login. Accounts with no email (phone / anonymous) can never be part of the
  // email allowlist, so we must not force them to 'client' — doing so used to
  // demote a linked admin and permanently lock the owner out.
  const hasEmail = Boolean(firebaseUser.email);
  const role = adminAccount ? 'admin' : (hasEmail ? 'client' : (existing.role || 'client'));
  // Keep a name the client set (e.g. in onboarding); fall back to auth data.
  const resolvedDisplayName = existing.displayName || baseProfile.displayName;
  const subscriptionStatus = existing.subscriptionStatus || baseProfile.subscriptionStatus;
  // Never overwrite an explicit admin decision; legacy docs without the field
  // count as approved only if they already hold an active subscription.
  const accountApproved = existing.accountApproved ?? (existing.subscriptionStatus === 'active' ? true : baseProfile.accountApproved);
  // A free-week account intentionally has packageId: null (startFreeWeek clears
  // the signup Momentum placeholder). Do not use `||` here: restoring the
  // placeholder on every auth refresh changes a rules-protected field and
  // causes a permission-denied loop that reopens the assessment wizard.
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
  // Only pay for a write when something actually changed. Previously every
  // single auth state change rewrote the doc (extra round-trip before the
  // dashboard could render). updatedAt is bumped only alongside a real change.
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
    try {
      await setDoc(userRef, { ...merged, updatedAt: serverTimestamp() }, { merge: true });
    } catch (error) {
      // Profile metadata sync is best effort. Never discard the persisted
      // profile (or block sign-in) because of a denied metadata write.
      console.warn('Could not sync profile metadata:', error);
      return existing;
    }
  }
  return merged;
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(hasFirebaseConfig);
  // Separate from `loading`: the first auth state is resolved once, but every
  // later sign-in still needs a profile before callers may act on the account.
  const [profileLoading, setProfileLoading] = useState(hasFirebaseConfig);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!auth) {
      setLoading(false);
      setProfileLoading(false);
      return undefined;
    }

    return onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setProfileLoading(true);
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
      setProfileLoading(false);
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
      profileLoading,
      authError,
      configured: hasFirebaseConfig,
      isAdmin: profile?.role === 'admin',
      hasActiveSubscription: profile?.subscriptionStatus === 'active',
      refreshProfile,
      async login(email, password) {
        setAuthError('');
        const cleanEmail = (email || '').trim();
        const credentials = await signInWithEmailAndPassword(auth, cleanEmail, password);
        return credentials.user;
      },
      async signup(name, email, password, contactPhone = '') {
        setAuthError('');
        const credentials = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(credentials.user, { displayName: name });
        try {
          await sendEmailVerification(credentials.user);
        } catch {
          // Non-fatal: account is still created even if the verification email fails to send.
        }
        const profileData = await ensureUserProfile(credentials.user, name, contactPhone);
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

      async loginWithGoogle(contactPhone = '') {
        setAuthError('');
        const credentials = await signInWithPopup(auth, googleProvider);
        const profileData = await ensureUserProfile(credentials.user, '', contactPhone);
        setProfile(profileData);
        return credentials.user;
      },
      createPhoneVerifier(containerId) {
        return new RecaptchaVerifier(auth, containerId, { size: 'invisible' });
      },
      async sendPhoneCode(phoneNumber, verifier) {
        setAuthError('');
        return signInWithPhoneNumber(auth, phoneNumber, verifier);
      },
      async confirmPhoneCode(confirmation, code, displayName) {
        setAuthError('');
        const credentials = await confirmation.confirm(code);
        const profileData = await ensureUserProfile(
          credentials.user,
          (displayName || '').trim() || credentials.user.phoneNumber,
          credentials.user.phoneNumber
        );
        setProfile(profileData);
        return credentials.user;
      },
      async logout() {
        await signOut(auth);
      }
    }),
    [authError, loading, profile, profileLoading, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
