import { useEffect, useRef, useState } from 'react';

// Adds `is-visible` to the returned ref's element the first time it scrolls
// into view. Pair with the `.reveal` / `.reveal.is-visible` classes.
// Respects reduced motion by revealing immediately without animation
// (the CSS handles that; this hook only toggles the class).
export function useReveal(options) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);
  const optionsRef = useRef(options);
  optionsRef.current = options;

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (typeof IntersectionObserver === 'undefined' || !('IntersectionObserver' in window)) {
      setVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setVisible(true);
            observer.disconnect();
          }
        });
      },
      { threshold: 0.12, ...(optionsRef.current || {}) }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return [ref, visible];
}
