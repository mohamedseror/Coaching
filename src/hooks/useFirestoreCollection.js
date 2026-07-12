

import { useEffect, useState } from 'react';
import {
  collection,
  db,
  getDocs,
  hasFirebaseConfig,
  limit,
  orderBy,
  query
} from '../firebase';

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



