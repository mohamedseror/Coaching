import { useEffect, useState } from 'react';

// Distance (px) below which the header is always shown.
const HIDE_AFTER = 80;
// Minimum upward movement (px) that reveals the header again.
const SHOW_DELTA = 6;
// Only the compact mobile header uses the reveal-on-scroll behaviour; desktop
// keeps its previous always-visible sticky header.
const COMPACT_QUERY = '(max-width: 900px)';

/**
 * Hides the mobile sticky header while the page scrolls down and reveals it as
 * soon as the user scrolls back up. `disabled` keeps the header permanently
 * visible (used while the mobile drawer is open).
 *
 * The header is only translated with CSS (`--hidden` class), never removed from
 * flow, so hiding/showing cannot shift the page content (no CLS).
 */
export function useHeaderVisibility(headerRef, disabled = false) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (disabled) {
      setHidden(false);
      return undefined;
    }

    const compact = window.matchMedia(COMPACT_QUERY);
    let frame = null;
    let lastY = Math.max(0, window.scrollY);

    const evaluate = () => {
      frame = null;
      if (!compact.matches) {
        setHidden(false);
        return;
      }
      const y = Math.max(0, window.scrollY);
      const delta = y - lastY;
      lastY = y;

      if (y <= HIDE_AFTER) {
        setHidden(false);
      } else if (delta > 0) {
        setHidden(true);
      } else if (delta <= -SHOW_DELTA) {
        setHidden(false);
      }
    };

    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(evaluate);
    };

    // Recompute after a resize / rotation or a breakpoint change so a desktop
    // window never leaves the header translated off-screen.
    const reset = () => {
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
      }
      lastY = Math.max(0, window.scrollY);
      if (!compact.matches || lastY <= HIDE_AFTER) setHidden(false);
    };

    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', reset);
    window.addEventListener('orientationchange', reset);
    compact.addEventListener('change', reset);

    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', reset);
      window.removeEventListener('orientationchange', reset);
      compact.removeEventListener('change', reset);
    };
  }, [disabled]);

  // Keyboard users must never be stranded on an off-screen header: as soon as
  // anything inside it receives focus, bring it back.
  useEffect(() => {
    const node = headerRef.current;
    if (!node) return undefined;
    const reveal = () => setHidden(false);
    node.addEventListener('focusin', reveal);
    return () => node.removeEventListener('focusin', reveal);
  }, [headerRef]);

  // Publish the real header height so anchored sections can be offset by it
  // (`html { scroll-padding-top: var(--site-header-offset) }`). The height
  // varies a lot between breakpoints (compact one-row header vs stacked
  // tablet layout), so measuring beats hardcoding a number per media query.
  useEffect(() => {
    const node = headerRef.current;
    if (!node) return undefined;
    const root = document.documentElement;
    const apply = () => {
      root.style.setProperty('--site-header-offset', `${Math.ceil(node.getBoundingClientRect().height)}px`);
    };
    apply();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', apply);
      return () => {
        window.removeEventListener('resize', apply);
        root.style.removeProperty('--site-header-offset');
      };
    }
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--site-header-offset');
    };
  }, [headerRef]);

  return hidden;
}
