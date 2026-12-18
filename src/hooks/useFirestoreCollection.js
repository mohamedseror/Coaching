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
  query,
  where
} from '../firebase';

// Live-syncs admin-edited price/name overrides for the 3 packages.
// Falls back to an empty object (meaning "use the defaults") if
// Firebase isn't configured or nothing has been edited yet.
export function useCMSContent(fallback = {}) {
  const [cmsData, setCmsData] = useState(fallback);
  const [imagesLoading, setImagesLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setImagesLoading(false);
      return undefined;
    }
    const unsubscribe = onSnapshot(
      doc(db, 'websiteCMS', 'images'),
      (snapshot) => {
        if (snapshot.exists()) {
          setCmsData(snapshot.data());
        }
        setImagesLoading(false);
      },
      () => setImagesLoading(false)
    );
    return () => unsubscribe();
  }, []);

  return { images: cmsData, imagesLoading };
}

export function usePackageOverrides() {
  const [overrides, setOverrides] = useState({});
  const [pricesLoading, setPricesLoading] = useState(true);

  useEffect(() => {
    if (!db) {
      setPricesLoading(false);
      return undefined;
    }
    const unsubscribe = onSnapshot(
      collection(db, 'packages'),
      (snapshot) => {
        const next = {};
        snapshot.docs.forEach((item) => {
          next[item.id] = item.data();
        });
        setOverrides(next);
        setPricesLoading(false);
      },
      () => setPricesLoading(false)
    );
    return () => unsubscribe();
  }, []);

  return { overrides, pricesLoading };
}

// Live-syncs the public transformation results (any number of docs).
// This is deliberately separate from any client-linked private photos —
// it only reads the admin-curated `transformations` collection, so it can
// never accidentally show a private client's linked progress photos.
export function usePublicResults(fallback) {
  const [results, setResults] = useState(fallback);

  useEffect(() => {
    if (!db) return undefined;
    const resultsQuery = query(collection(db, 'transformations'), orderBy('createdAt', 'desc'), limit(12));
    const unsubscribe = onSnapshot(
      resultsQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        // Legacy docs predate createdAt: keep them after dated ones, stable by id.
        rows.sort((a, b) => {
          const at = a.createdAt?.seconds || 0;
          const bt = b.createdAt?.seconds || 0;
          if (bt !== at) return bt - at;
          return String(a.id).localeCompare(String(b.id));
        });
        setResults(rows);
      },
      () => setResults(fallback)
    );
    return () => unsubscribe();
  }, [fallback]);

  return results;
}

export function useFirestoreCollection(collectionName, fallback = [], max = 12, options = {}) {
  const [items, setItems] = useState(fallback);
  const [loading, setLoading] = useState(hasFirebaseConfig);
  // Free preview videos use an equality-only query so Firestore does not need
  // a composite index; the caller sorts by createdAt if order matters.
  const freePreviewOnly = options.freePreviewOnly === true;
  // Callers gate restricted collections by access state; when disabled we
  // never issue the query (avoids permission-denied listener errors).
  const enabled = options.enabled !== false;

  useEffect(() => {
    let cancelled = false;

    async function loadItems() {
      if (!db || !enabled) {
        if (!enabled) setItems([]);
        setLoading(false);
        return;
      }

      try {
        const base = collection(db, collectionName);
        const q = freePreviewOnly
          ? query(base, where('freePreview', '==', true), limit(max))
          : query(base, orderBy('createdAt', 'desc'), limit(max));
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
  }, [collectionName, fallback, freePreviewOnly, max, enabled]);

  return { items, loading };
}

// Cloudinary serves the stored original unless asked otherwise. Injecting a
// lightweight transformation (auto format/quality, capped width) shrinks
// admin-uploaded photos (hero, gallery, receipts) with zero quality loss
// at display sizes. Skips URLs that already carry transformations.
function optimizeCloudinaryUrl(url) {
  if (typeof url !== 'string') return url;
  const marker = '/image/upload/';
  const index = url.indexOf(marker);
  if (index === -1) return url;
  const after = url.slice(index + marker.length);
  const firstSegment = after.split('/')[0];
  if (/^v\d+$/.test(firstSegment) || !/[_ ,]/.test(firstSegment)) {
    return `${url.slice(0, index + marker.length)}f_auto,q_auto,w_1000/${after}`;
  }
  return url;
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
        setUrl(optimizeCloudinaryUrl(path));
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
