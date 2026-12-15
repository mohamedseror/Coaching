// Nutrition empty state: a photoreal grocery basket on a 3D turntable.
// Hover drives a full 360° Y-rotation (cursor left -> right spins the basket).
// A few loose produce items sit inside the basket mouth and slide with the
// cursor, clipped to the basket opening so they never escape.

import { useId, useRef, useState } from 'react';
import basketImage from '../assets/nutrition-basket.png';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const ITEMS = [
  { id: 'tomato', cx: 58, cy: 46, r: 7.2, color: '#d85a4a', highlight: '#f3a79a', leaf: '#6f9a58' },
  { id: 'pepper', cx: 72, cy: 50, r: 6.4, color: '#e2a23a', highlight: '#f6d48a', leaf: '#6f9a58' },
  { id: 'avocado', cx: 44, cy: 52, r: 6.8, color: '#7da45a', highlight: '#c7dda1', leaf: '#5f8648' },
  { id: 'leaf', cx: 64, cy: 40, r: 5.2, color: '#7fb06a', highlight: '#cfe6a8', leaf: '#5f8648' },
];

export function NutritionBasket({ className = '', label }) {
  const frameRef = useRef(null);
  const uid = useId().replace(/[^a-zA-Z0-9-]/g, '');
  const clipId = `basket-mouth-${uid}`;
  const shadowId = `item-shadow-${uid}`;
  const [view, setView] = useState({ yaw: -18, pitch: 8, itemX: 0, itemY: 0, active: false });

  const handleMove = (event) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width; // 0..1
    const y = (event.clientY - rect.top) / rect.height; // 0..1
    const relX = (x - 0.5) * 2; // -1..1
    const relY = (y - 0.5) * 2;

    // Cursor drives a full 360° spin across the frame width.
    const yaw = (x - 0.5) * 360;
    const pitch = 10 - y * 8;
    setView({
      yaw,
      pitch,
      itemX: clamp(relX * 11, -12, 12),
      itemY: clamp(relY * 3, -3, 3),
      active: true,
    });
  };

  const handleLeave = () => setView({ yaw: -18, pitch: 8, itemX: 0, itemY: 0, active: false });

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
          style={{ transform: `rotateX(${view.pitch}deg) rotateY(${view.yaw}deg)` }}
        >
          <div className="nutrition-basket-face nutrition-basket-face--front">
            <img src={basketImage} alt="" className="nutrition-basket-image" draggable="false" loading="lazy" />
          </div>
          <div className="nutrition-basket-face nutrition-basket-face--back" aria-hidden="true">
            <img src={basketImage} alt="" className="nutrition-basket-image" draggable="false" loading="lazy" />
          </div>

          {/* Loose items that move inside the basket opening */}
          <div className="nutrition-basket-items" aria-hidden="true">
            <svg viewBox="0 0 100 100" className="nutrition-basket-items-svg" preserveAspectRatio="none">
              <defs>
                <clipPath id={clipId}>
                  {/* Basket opening: an ellipse around the visible interior */}
                  <ellipse cx="50" cy="46" rx="26" ry="13" />
                </clipPath>
                <filter id={shadowId} x="-20%" y="-20%" width="140%" height="160%">
                  <feDropShadow dx="0" dy="0.8" stdDeviation="0.8" floodColor="#2a1a10" floodOpacity="0.25" />
                </filter>
              </defs>
              <g clipPath={`url(#${clipId})`}>
                <g
                  className="nutrition-basket-items-shift"
                  style={{ transform: `translate(${view.itemX}px, ${view.itemY}px)` }}
                >
                  {/* soft ground shadow inside basket */}
                  <ellipse cx="50" cy="56" rx="22" ry="5" fill="rgba(60,35,18,0.18)" />
                  {ITEMS.map((item, index) => (
                    <g key={item.id} filter={`url(#${shadowId})`} style={{ transformOrigin: `${item.cx}px ${item.cy}px` }}>
                      <ellipse
                        cx={item.cx + (index % 2 === 0 ? -1 : 1) * 0.6}
                        cy={item.cy + item.r * 0.75}
                        rx={item.r * 0.85}
                        ry={item.r * 0.28}
                        fill="rgba(40,22,10,0.18)"
                      />
                      <circle cx={item.cx} cy={item.cy} r={item.r} fill={item.color} />
                      <circle cx={item.cx - item.r * 0.28} cy={item.cy - item.r * 0.28} r={item.r * 0.45} fill={item.highlight} opacity="0.55" />
                      <path
                        d={`M ${item.cx} ${item.cy - item.r + 0.6} C ${item.cx - 2.2} ${item.cy - item.r - 2.2} ${item.cx - 4.2} ${item.cy - item.r - 1.2} ${item.cx - 4.8} ${item.cy - item.r - 3.2} C ${item.cx - 2.4} ${item.cy - item.r - 3.4} ${item.cx - 0.6} ${item.cy - item.r - 2.4} ${item.cx} ${item.cy - item.r + 0.4}`}
                        fill={item.leaf}
                      />
                    </g>
                  ))}
                </g>
              </g>
            </svg>
          </div>
        </div>
      </div>
      <div className="nutrition-basket-glow" aria-hidden="true" />
    </div>
  );
}
