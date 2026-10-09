import { useEffect, useState, useCallback } from 'react';
import {
  addDoc,
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from '../firebase';
import { arrayUnion } from 'firebase/firestore';

/**
 * Creates a notification in Firestore with built-in idempotency protection.
 * If a custom `id` is provided (e.g. `payment_reservation123`), it checks if doc
 * already exists before writing to prevent duplicate notifications.
 */
export async function createNotification({
  id,
  type = 'general',
  title = '',
  body = '',
  recipientType = 'admin',
  recipientId = null,
  priority = 'normal',
  actionType = null,
  actionTarget = null,
  expiresAt = null,
  createdBy = 'system'
}) {
  if (!db) return null;

  const payload = {
    type,
    title,
    body,
    recipientType,
    recipientId: recipientId || null,
    priority: priority || 'normal',
    actionType: actionType || null,
    actionTarget: actionTarget || null,
    expiresAt: expiresAt || null,
    createdBy: createdBy || 'system',
    read: false,
    readBy: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  };

  try {
    if (id) {
      const notifRef = doc(db, 'notifications', id);
      const snap = await getDoc(notifRef);
      if (snap.exists()) {
        // Already created - skip duplicate event creation
        return snap.data();
      }
      await setDoc(notifRef, payload);
      return { id, ...payload };
    }

    const colRef = collection(db, 'notifications');
    const docRef = await addDoc(colRef, payload);
    return { id: docRef.id, ...payload };
  } catch (err) {
    console.error('Error creating notification:', err);
    return null;
  }
}

/**
 * Real-time notification hook for Elevate with Malek.
 */
export function useNotifications(user, isAdmin) {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!db || !user?.uid) {
      setNotifications([]);
      setLoading(false);
      return undefined;
    }

    const getTime = (item) => {
      if (!item?.createdAt) return 0;
      if (item.createdAt.seconds) return item.createdAt.seconds * 1000;
      if (item.createdAt.toDate) return item.createdAt.toDate().getTime();
      return new Date(item.createdAt).getTime() || 0;
    };

    const filterExpired = (items) => {
      const now = new Date();
      return items.filter((item) => {
        if (item.expiresAt) {
          const expDate = item.expiresAt?.seconds
            ? new Date(item.expiresAt.seconds * 1000)
            : new Date(item.expiresAt);
          if (expDate < now) return false;
        }
        return true;
      });
    };

    if (isAdmin) {
      // Admin listens to recent system notifications only (bounded:
      // the full history would re-download on every write as it grows).
      const qAdmin = query(collection(db, 'notifications'), orderBy('createdAt', 'desc'), limit(100));
      const unsub = onSnapshot(
        qAdmin,
        (snapshot) => {
          const items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
          items.sort((a, b) => getTime(b) - getTime(a));
          setNotifications(filterExpired(items));
          setLoading(false);
        },
        (err) => {
          console.warn('Error fetching admin notifications snapshot:', err);
          setLoading(false);
        }
      );
      return () => unsub();
    }

    // Regular client listens to broadcast ('all') and direct ('client' + user.uid) queries separately
    // to strictly comply with Firestore security rules and avoid complex index requirements.
    let allDocs = [];
    let clientDocs = [];

    const updateClientNotifications = () => {
      const combinedMap = new Map();
      [...allDocs, ...clientDocs].forEach((item) => combinedMap.set(item.id, item));
      const items = Array.from(combinedMap.values());
      items.sort((a, b) => getTime(b) - getTime(a));
      setNotifications(filterExpired(items));
      setLoading(false);
    };

    const qAll = query(
      collection(db, 'notifications'),
      where('recipientType', '==', 'all')
    );

    const qClient = query(
      collection(db, 'notifications'),
      where('recipientType', '==', 'client'),
      where('recipientId', '==', user.uid)
    );

    const unsubAll = onSnapshot(
      qAll,
      (snapshot) => {
        allDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        updateClientNotifications();
      },
      (err) => {
        console.warn('Error fetching broadcast notifications snapshot:', err);
        setLoading(false);
      }
    );

    const unsubClient = onSnapshot(
      qClient,
      (snapshot) => {
        clientDocs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        updateClientNotifications();
      },
      (err) => {
        console.warn('Error fetching client notifications snapshot:', err);
        setLoading(false);
      }
    );

    return () => {
      unsubAll();
      unsubClient();
    };
  }, [user?.uid, isAdmin]);

  // Read state is per-viewer for shared items: an admin opening a client-bound
  // notification must never clear that client's own unread state (and vice versa).
  // 'all' broadcasts and admin views of non-admin items track per-user readBy;
  // owners reading their own direct items (and admins reading admin items) use the
  // shared `read` flag, exactly as before.
  const isOwnDirectItem = useCallback(
    (item) => item && item.recipientType !== 'all' && (item.recipientId === user?.uid || (item.recipientType === 'admin' && isAdmin)),
    [user?.uid, isAdmin]
  );

  const shouldUsePersonalRead = useCallback(
    (item) => item && (item.recipientType === 'all' || !isOwnDirectItem(item)),
    [isOwnDirectItem]
  );

  const isUnread = useCallback(
    (item) => {
      if (!user?.uid || !item) return false;
      if (shouldUsePersonalRead(item)) {
        return !Array.isArray(item.readBy) || !item.readBy.includes(user.uid);
      }
      return !item.read;
    },
    [user?.uid, shouldUsePersonalRead]
  );

  const unreadCount = notifications.filter(isUnread).length;

  const markAsRead = useCallback(
    async (notificationId) => {
      if (!db || !user?.uid || !notificationId) return;
      const target = notifications.find((n) => n.id === notificationId);
      if (!target) return;

      try {
        const notifRef = doc(db, 'notifications', notificationId);
        if (shouldUsePersonalRead(target)) {
          await updateDoc(notifRef, {
            readBy: arrayUnion(user.uid),
            updatedAt: serverTimestamp()
          });
        } else {
          await updateDoc(notifRef, {
            read: true,
            updatedAt: serverTimestamp()
          });
        }
      } catch (err) {
        console.error('Failed to mark notification as read:', err);
      }
    },
    [notifications, user?.uid, shouldUsePersonalRead]
  );

  const markAllAsRead = useCallback(async () => {
    if (!db || !user?.uid) return;
    const unreadItems = notifications.filter(isUnread);
    if (unreadItems.length === 0) return;

    try {
      await Promise.all(
        unreadItems.map((item) => {
          const notifRef = doc(db, 'notifications', item.id);
          if (shouldUsePersonalRead(item)) {
            return updateDoc(notifRef, {
              readBy: arrayUnion(user.uid),
              updatedAt: serverTimestamp()
            });
          }
          return updateDoc(notifRef, {
            read: true,
            updatedAt: serverTimestamp()
          });
        })
      );
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  }, [isUnread, notifications, user?.uid, shouldUsePersonalRead]);

  const deleteNotification = useCallback(
    async (notificationId) => {
      if (!db || !notificationId) return;
      try {
        await deleteDoc(doc(db, 'notifications', notificationId));
      } catch (err) {
        console.error('Failed to delete notification:', err);
      }
    },
    []
  );

  const sendClientNotification = useCallback(
    async (data) => {
      return createNotification({
        ...data,
        createdBy: user?.uid || 'admin'
      });
    },
    [user?.uid]
  );

  return {
    notifications,
    unreadCount,
    loading,
    isUnread,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    sendClientNotification
  };
}
