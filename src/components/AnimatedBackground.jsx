import { useEffect, useRef } from 'react';

// Brand palettes as "r,g,b" triplets (alpha is animated per orb).
const PALETTES = {
  dark: ['45,150,135', '201,162,39', '90,110,200', '150,80,140'],
  light: ['18,90,84', '168,146,84', '100,140,200', '150,110,150']
};

/**
 * Ambient animated background: slow-drifting soft orbs in brand colors,
 * rendered on a fixed canvas behind everything (pointer-events: none).
 * - Zero dependencies, DPR capped, orb count scales with viewport.
 * - Honors prefers-reduced-motion (no loop at all; CSS hides the canvas).
 * - Tab-hidden pauses automatically (rAF), resize reseeds.
 */
export default function AnimatedBackground({ theme }) {
  const canvasRef = useRef(null);
  const themeRef = useRef(theme);
  themeRef.current = theme === 'light' ? 'light' : 'dark';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return undefined;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let w = 0;
    let h = 0;
    let raf = 0;
    let orbs = [];

    const seed = () => {
      const count = Math.max(12, Math.min(42, Math.round((w * h) / 52000)));
      orbs = Array.from({ length: count }, (_, i) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 110 + Math.random() * 220,
        ci: i % 4,
        vx: (Math.random() - 0.5) * 0.16,
        vy: (Math.random() - 0.5) * 0.13,
        a: 0.07 + Math.random() * 0.08,
        ph: Math.random() * Math.PI * 2,
        sp: 0.0012 + Math.random() * 0.0018
      }));
    };

    const resize = () => {
      const d = Math.min(window.devicePixelRatio || 1, 1.5);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.max(1, Math.round(w * d));
      canvas.height = Math.max(1, Math.round(h * d));
      ctx.setTransform(d, 0, 0, d, 0, 0);
      seed();
    };

    const frame = () => {
      const palette = PALETTES[themeRef.current] || PALETTES.dark;
      ctx.clearRect(0, 0, w, h);
      for (const o of orbs) {
        o.ph += o.sp;
        o.x += o.vx;
        o.y += o.vy;
        const m = o.r;
        if (o.x < -m) o.x = w + m;
        else if (o.x > w + m) o.x = -m;
        if (o.y < -m) o.y = h + m;
        else if (o.y > h + m) o.y = -m;
        const pulse = o.a * (0.72 + 0.28 * Math.sin(o.ph));
        const g = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, o.r);
        g.addColorStop(0, `rgba(${palette[o.ci]},${pulse.toFixed(3)})`);
        g.addColorStop(1, `rgba(${palette[o.ci]},0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r, 0, 6.2832);
        ctx.fill();
      }
      raf = requestAnimationFrame(frame);
    };

    resize();
    window.addEventListener('resize', resize);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="animated-bg" aria-hidden="true" />;
}
