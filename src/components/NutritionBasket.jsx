// Nutrition empty state: a small 3D market bowl the user can spin 360° with
// the cursor. A few loose items sit inside the bowl and slide with hover,
// clipped to the bowl opening so they never escape.

import { useId, useRef, useState } from 'react';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const ITEMS = [
  { id: 'tomato', cx: 52, cy: 52, rx: 6.8, ry: 6.2, color: '#d96557', light: '#f0a79a', stem: '#6f9a5a' },
  { id: 'lemon', cx: 68, cy: 56, rx: 6.2, ry: 5.4, color: '#e7c86a', light: '#f7e6a8', stem: '#8a9a52' },
  { id: 'avocado', cx: 38, cy: 58, rx: 5.8, ry: 7.2, color: '#7ea45f', light: '#c6dca3', stem: '#6a8a4e' },
  { id: 'leaf', cx: 58, cy: 44, rx: 4.8, ry: 7.2, color: '#7fb06a', light: '#cfe6a8', stem: '#5f8648', leaf: true },
];

export function NutritionBasket({ className = '', label }) {
  const frameRef = useRef(null);
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const clipId = `bowl-mouth-${uid}`;
  const shadowId = `bowl-shadow-${uid}`;
  const [view, setView] = useState({ yaw: -24, pitch: 10, itemX: 0, itemY: 0, active: false });

  const handleMove = (event) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width; // 0..1
    const y = (event.clientY - rect.top) / rect.height; // 0..1
    const relX = (x - 0.5) * 2;
    const relY = (y - 0.5) * 2;

    // Cursor drives a full 360° spin.
    const yaw = (x - 0.5) * 360;
    const pitch = 12 - y * 10;
    setView({
      yaw,
      pitch,
      itemX: clamp(relX * 10, -12, 12),
      itemY: clamp(relY * 3, -3, 3),
      active: true,
    });
  };

  const handleLeave = () => setView({ yaw: -24, pitch: 10, itemX: 0, itemY: 0, active: false });

  return (
    <div
      ref={frameRef}
      className={`nutrition-basket-frame ${className}`.trim()}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      aria-label={label}
      role="img"
    >
      <div className="nutrition-basket-scene">
        <div
          className={`nutrition-basket-turntable ${view.active ? 'is-active' : ''}`.trim()}
          style={{ '--pitch': `${view.pitch}deg`, '--yaw': `${view.yaw}deg` }}
        >
          {/* 3D bowl */}
          <svg viewBox="0 0 200 160" className="nutrition-bowl-svg" aria-hidden="true">
            <defs>
              <linearGradient id={`bowl-body-${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#f4ead8" />
                <stop offset="55%" stopColor="#e2d2b8" />
                <stop offset="100%" stopColor="#cbb89a" />
              </linearGradient>
              <linearGradient id={`bowl-inner-${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#d8c7a8" />
                <stop offset="100%" stopColor="#bfae93" />
              </linearGradient>
              <linearGradient id={`bowl-rim-${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="#fbf5e8" />
                <stop offset="100%" stopColor="#d8c7aa" />
              </linearGradient>
              <clipPath id={clipId}>
                <ellipse cx="100" cy="62" rx="54" ry="18" />
              </clipPath>
              <filter id={shadowId} x="-10%" y="-10%" width="130%" height="150%">
                <feDropShadow dx="0" dy="1.2" stdDeviation="1.1" floodColor="#3a2818" floodOpacity="0.25" />
              </filter>
            </defs>

            {/* ground shadow */}
            <ellipse cx="100" cy="136" rx="62" ry="10" fill="rgba(52,34,18,0.16)" />

            {/* bowl body */}
            <path
              d="M38 62 C40 102 58 126 100 126 C142 126 160 102 162 62"
              fill={`url(#bowl-body-${uid})`}
              stroke="#c9b896"
              strokeWidth="1.2"
            />
            {/* inner wall */}
            <path
              d="M46 64 C50 96 66 114 100 114 C134 114 150 96 154 64"
              fill={`url(#bowl-inner-${uid})`}
              opacity="0.55"
            />
            {/* subtle base line */}
            <path d="M72 126 C82 132 118 132 128 126" fill="none" stroke="#bda989" strokeWidth="1.2" />

            {/* contents clipped to opening */}
            <g clipPath={`url(#${clipId})`}>
              <ellipse cx="100" cy="70" rx="50" ry="14" fill="#cdbb9f" opacity="0.45" />
              <g
                className="nutrition-basket-items-shift"
                style={{ '--item-x': `${view.itemX}px`, '--item-y': `${view.itemY}px` }}
              >
                <ellipse cx="100" cy="76" rx="36" ry="8" fill="rgba(60,36,18,0.14)" />
                {ITEMS.map((item, index) => (
                  <g key={item.id} filter={`url(#${shadowId})`}>
                    <ellipse
                      cx={item.cx + (index % 2 === 0 ? -1 : 1) * 0.8}
                      cy={item.cy + item.ry * 0.75}
                      rx={item.rx * 0.9}
                      ry={item.ry * 0.32}
                      fill="rgba(40,22,10,0.16)"
                    />
                    {item.leaf ? (
                      <path
                        d={`M ${item.cx} ${item.cy - item.ry} C ${item.cx - 7} ${item.cy - 3} ${item.cx - 6} ${item.cy + 5} ${item.cx} ${item.cy + item.ry} C ${item.cx + 6} ${item.cy + 5} ${item.cx + 7} ${item.cy - 3} ${item.cx} ${item.cy - item.ry} Z`}
                        fill={item.color}
                      />
                    ) : (
                      <ellipse cx={item.cx} cy={item.cy} rx={item.rx} ry={item.ry} fill={item.color} />
                    )}
                    <ellipse cx={item.cx - item.rx * 0.28} cy={item.cy - item.ry * 0.28} rx={item.rx * 0.4} ry={item.ry * 0.35} fill={item.light} opacity="0.55" />
                    <path
                      d={`M ${item.cx} ${item.cy - item.ry + 1} C ${item.cx - 1.8} ${item.cy - item.ry - 2.2} ${item.cx - 3.6} ${item.cy - item.ry - 1.2} ${item.cx - 4.2} ${item.cy - item.ry - 3.2} C ${item.cx - 2.2} ${item.cy - item.ry - 3.4} ${item.cx - 0.5} ${item.cy - item.ry - 2.2} ${item.cx} ${item.cy - item.ry + 0.6}`}
                      fill={item.stem}
                    />
                  </g>
                ))}
              </g>
            </g>

            {/* rim (front) */}
            <ellipse cx="100" cy="62" rx="62" ry="20" fill="none" stroke="#d8c9ad" strokeWidth="2" />
            <ellipse cx="100" cy="62" rx="54" ry="16" fill={`url(#bowl-rim-${uid})`} fillOpacity="0.18" stroke="#eadfca" strokeWidth="1.2" />
            <path d="M44 66 C58 78 142 78 156 66" fill="none" stroke="#bfae93" strokeWidth="1" opacity="0.7" />
          </svg>
        </div>
      </div>
      <div className="nutrition-basket-glow" aria-hidden="true" />
    </div>
  );
}
