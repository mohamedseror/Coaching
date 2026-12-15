// Nutrition empty state: Hairline basket (on-brand) made interactive.
// - Hover moves the whole basket in 3D and can spin it a full 360°.
// - A few colorful items sit inside the basket and slide left/right with hover,
//   clipped to the basket opening so they never leave the basket.

import { useEffect, useId, useRef, useState } from 'react';
import { Basket } from '@lucasmarkes/hairline/react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Rim opening in the Hairline 400x320 space (centre x,y and radii).
const RIM = { cx: 200, cy: 135.5, rx: 128, ry: 64 };

const produceMarkup = (clipId) => `
  <defs>
    <clipPath id="${clipId}">
      <ellipse cx="${RIM.cx}" cy="${RIM.cy}" rx="${RIM.rx}" ry="${RIM.ry}" />
    </clipPath>
  </defs>
  <g clip-path="url(#${clipId})">
    <g data-produce-shift="1">
      <g transform="translate(0 32)">
        <!-- soft bed shadow -->
        <ellipse cx="200" cy="176" rx="78" ry="18" fill="rgba(60,36,18,0.10)" />

        <!-- leafy greens back -->
        <path d="M188 136 C176 118 180 100 194 92 C206 104 202 124 196 138 Z" fill="#8fbe72" stroke="#6b8f52" stroke-width="1" />
        <path d="M214 136 C208 118 214 100 228 92 C236 106 228 124 220 138 Z" fill="#7fb062" stroke="#648a4d" stroke-width="1" />
        <path d="M202 132 C196 114 202 98 214 90 C222 104 216 122 208 134 Z" fill="#a3ca82" stroke="#6b8f52" stroke-width="1" />

        <!-- avocado -->
        <ellipse cx="146" cy="178" rx="24" ry="13" fill="rgba(45,28,14,0.10)" />
        <ellipse cx="146" cy="154" rx="24" ry="28" fill="#7ea45f" stroke="#64824c" stroke-width="1" />
        <ellipse cx="146" cy="158" rx="16" ry="18" fill="#dce9b8" />
        <circle cx="146" cy="162" r="7" fill="#8a5a3a" />
        <ellipse cx="138" cy="146" rx="6" ry="8" fill="#b9d38f" opacity="0.7" />

        <!-- tomato -->
        <ellipse cx="236" cy="182" rx="22" ry="11" fill="rgba(45,28,14,0.10)" />
        <circle cx="236" cy="156" r="24" fill="#dc6558" stroke="#b65449" stroke-width="1" />
        <circle cx="228" cy="148" r="7" fill="#f2a79b" opacity="0.65" />
        <path d="M236 134 L236 126 M236 134 L227 130 M236 134 L245 130 M236 134 L231 139 M236 134 L241 139" stroke="#6d9758" stroke-width="1.6" stroke-linecap="round" fill="none" />

        <!-- lemon front -->
        <ellipse cx="190" cy="184" rx="24" ry="12" fill="rgba(45,28,14,0.10)" />
        <ellipse cx="190" cy="164" rx="26" ry="18" fill="#efcf63" stroke="#c9a84a" stroke-width="1" />
        <ellipse cx="182" cy="158" rx="7" ry="5" fill="#fbf0a8" opacity="0.75" />
        <path d="M214 160 L220 156 L218 163 Z" fill="#8aab58" />
        <path d="M166 164 L160 160 L162 167 Z" fill="#8aab58" />
      </g>
    </g>
  </g>
`;

export function NutritionBasket({ className = '', label }) {
  const frameRef = useRef(null);
  const hostRef = useRef(null);
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const clipId = `basket-mouth-${uid}`;
  const [view, setView] = useState({ yaw: -20, pitch: 8, itemX: 0 });

  const handleMove = (event) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const relX = (x - 0.5) * 2;
    setView({
      yaw: (x - 0.5) * 360,
      pitch: 10 - y * 8,
      itemX: clamp(relX * 14, -16, 16),
    });
  };

  const handleLeave = () => setView({ yaw: -20, pitch: 8, itemX: 0 });

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 400 320');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.position = 'absolute';
    svg.style.inset = '0';
    svg.style.width = '100%';
    svg.style.height = '100%';
    svg.style.pointerEvents = 'none';
    svg.innerHTML = produceMarkup(clipId);
    host.append(svg);

    const shiftGroup = svg.querySelector('[data-produce-shift="1"]');

    // Keep produce aligned to basket tilt by following the rim ring bbox.
    const layer = svg.querySelector('g');
    const basketGroup = () => {
      const other = [...host.querySelectorAll(':scope > svg')].find((node) => node !== svg);
      return other ? other.querySelector('g') : null;
    };
    let ring = null;
    let rest = null;
    let frame = 0;

    const measure = (node) => {
      const box = node.getBBox();
      return { cx: box.x + box.width / 2, cy: box.y + box.height / 2, w: box.width, h: box.height };
    };

    const follow = () => {
      frame = 0;
      if (!ring || !ring.isConnected) {
        const group = basketGroup();
        ring = group ? group.children[3] : null;
        rest = null;
      }
      if (!ring) return;
      const now = measure(ring);
      if (!now.w || !now.h) return;
      if (!rest) {
        rest = now;
        layer.removeAttribute('transform');
        return;
      }
      const sx = now.w / rest.w;
      const sy = now.h / rest.h;
      const tx = now.cx - sx * rest.cx;
      const ty = now.cy - sy * rest.cy;
      layer.setAttribute('transform', `matrix(${sx} 0 0 ${sy} ${tx} ${ty})`);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(follow);
    };

    const observer = new MutationObserver(schedule);
    const watch = () => {
      const group = basketGroup();
      if (!group) return;
      const node = group.children[3];
      if (node && node !== ring) {
        ring = node;
        rest = null;
        observer.observe(node, { attributes: true, attributeFilter: ['d'] });
        schedule();
      }
    };

    watch();
    const retry = window.setInterval(watch, 200);

    // expose shift group for React updates via a tiny custom prop
    svg.__shiftGroup = shiftGroup;

    return () => {
      window.clearInterval(retry);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      svg.remove();
    };
  }, [clipId]);

  // Move items left/right inside the clipped opening.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const svg = [...host.querySelectorAll(':scope > svg')].find((node) => node.__shiftGroup);
    const shiftGroup = svg && svg.__shiftGroup;
    if (shiftGroup) shiftGroup.setAttribute('transform', `translate(${view.itemX} 0)`);
  }, [view.itemX]);

  return (
    <div
      ref={frameRef}
      className={`nutrition-basket-frame ${className}`.trim()}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onPointerCancel={handleLeave}
      aria-label={label}
      role="img"
    >
      <div className="nutrition-basket-scene">
        <div
          className="nutrition-basket-turntable"
          style={{ transform: `rotateX(${view.pitch}deg) rotateY(${view.yaw}deg)` }}
        >
          <div className="nutrition-basket-figure-wrap" ref={hostRef}>
            <Basket className="nutrition-basket-hairline" intensity={0.35} play aria-hidden="true" />
          </div>
        </div>
        <div className="nutrition-basket-floor-shadow" aria-hidden="true" />
      </div>
    </div>
  );
}
