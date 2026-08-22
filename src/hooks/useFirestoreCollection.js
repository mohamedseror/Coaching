import { useEffect, useState } from 'react';
import {
  collection,
  db,
  doc,
  getDocs,
  hasFirebaseConfig,
  limit,
  onSnapshot,
  orderBy,
  query
} from '../firebase';

// Live-syncs admin-edited price/name overrides for the 3 packages.
// Falls back to an empty object (meaning "use the defaults") if
// Firebase isn't configured or nothing has been edited yet.
export function useCMSContent(fallback = {}) {
  const [cmsData, setCmsData] = useState(fallback);

  useEffect(() => {
    if (!db) return undefined;
    const unsubscribe = onSnapshot(doc(db, 'websiteCMS', 'images'), (snapshot) => {
      if (snapshot.exists()) {
        setCmsData(snapshot.data());
      }
    });
    return () => unsubscribe();
  }, []);

  return cmsData;
}

export function usePackageOverrides() {
  const [overrides, setOverrides] = useState({});

  useEffect(() => {
    if (!db) return undefined;
    const unsubscribe = onSnapshot(collection(db, 'packages'), (snapshot) => {
      const next = {};
      snapshot.docs.forEach((item) => {
        next[item.id] = item.data();
      });
      setOverrides(next);
    });
    return () => unsubscribe();
  }, []);

  return overrides;
}

// Live-syncs the 3 fixed public "results" slots (result1/result2/result3).
// This is deliberately separate from any client-linked private photos —
// it always reads exactly those 3 doc IDs, so it can never accidentally
// show a private client's linked progress photos on the public homepage.
export function usePublicResults(fallback) {
  const [results, setResults] = useState(fallback);

  useEffect(() => {
    if (!db) return undefined;
    const ids = ['result1', 'result2', 'result3'];
    const unsubscribes = ids.map((id, index) =>
      onSnapshot(doc(db, 'transformations', id), (snapshot) => {
        setResults((current) => {
          const next = [...current];
          next[index] = snapshot.exists() ? { id, ...snapshot.data() } : fallback[index];
          return next;
        });
      })
    );
    return () => unsubscribes.forEach((unsub) => unsub());
  }, [fallback]);

  return results;
}

export function useFirestoreCollection(collectionName, fallback = [], max = 12) {
  const [items, setItems] = useState(fallback);
  const [loading, setLoading] = useState(hasFirebaseConfig);

  useEffect(() => {
    let cancelled = false;

    async function loadItems() {
      if (!db) {
        setLoading(false);
        return;
      }

      try {
        const q = query(collection(db, collectionName), orderBy('createdAt', 'desc'), limit(max));
        const snapshot = await getDocs(q);
        const docs = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        if (!cancelled && docs.length) setItems(docs);
      } catch {
        if (!cancelled) setItems(fallback);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadItems();

    return () => {
      cancelled = true;
    };
  }, [collectionName, fallback, max]);

  return { items, loading };
}

export function useStorageUrl(path) {
  const [url, setUrl] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadUrl() {
      if (!path) return;
      // Direct URLs (http/https), public-folder paths, and bundled asset imports
      // (which resolve to a root-relative path) can be used as-is — no Storage lookup needed.
      if (/^(https?:\/\/|\/|data:|blob:)/i.test(path)) {
        setUrl(path);
        return;
      }
      if (!hasFirebaseConfig) return;
      const { getDownloadURL, ref, storage } = await import('../firebase');
      try {
        const downloadUrl = await getDownloadURL(ref(storage, path));
        if (!cancelled) setUrl(downloadUrl);
      } catch {
        if (!cancelled) setUrl('');
      }
    }
    loadUrl();
    return () => {
      cancelled = true;
    };
  }, [path]);

  return url;
}
