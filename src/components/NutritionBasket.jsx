// Nutrition empty state: a photorealistic grocery basket, used as the visual
// anchor for "no plan yet". The image sits inside a softly rounded frame and
// gets a gentle idle float plus a pointer-driven tilt so it feels alive, while
// staying fully contained inside the frame (no overflow, no text, no overlays).

import { useRef, useState } from 'react';
import basketImage from '../assets/nutrition-basket.png';

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

export function NutritionBasket({ className = '', label }) {
  const frameRef = useRef(null);
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, lift: 0 });

  const handleMove = (event) => {
    const frame = frameRef.current;
    if (!frame) return;
    const rect = frame.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    const ry = clamp((x - 0.5) * 10, -6, 6);
    const rx = clamp((0.5 - y) * 10, -6, 6);
    setTilt({ rx, ry, lift: 1 });
  };

  const handleLeave = () => setTilt({ rx: 0, ry: 0, lift: 0 });

  return (
    <div
      ref={frameRef}
      className={`nutrition-basket-frame ${className}`.trim()}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      aria-label={label}
      role="img"
    >
      <div className="nutrition-basket-float">
        <img
          src={basketImage}
          alt={label || ''}
          className="nutrition-basket-image"
          style={{
            transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) translateY(${tilt.lift ? -4 : 0}px) scale(${tilt.lift ? 1.015 : 1})`,
          }}
          draggable="false"
          loading="lazy"
        />
      </div>
    </div>
  );
}
