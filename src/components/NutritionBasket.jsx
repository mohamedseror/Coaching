// Nutrition empty state: the Hairline basket with a small market haul sitting in
// it. The produce is a second <svg> appended inside the figure's own element, so
// it shares the figure's viewBox, palette variables and stroke weight, and the
// browser keeps both layers aligned at any size.
//
// Geometry, in the figure's 400x320 space: the basket's rim is an ellipse centred
// at (200, 135.5) with radii 132 / 68.5, and the figure tilts on pointer move, so
// the produce is clipped to the region above the rim's near edge and the figure is
// left untitled (pointer-events: none) to keep the two layers locked together.

import { useEffect, useId, useRef } from 'react';
import { Basket } from '@lucasmarkes/hairline/react';

const RIM = { cx: 200, cy: 135.5, rx: 132, ry: 68.5 };

const produce = (clipId) => `
  <defs>
    <clipPath id="${clipId}">
      <path d="M ${RIM.cx - RIM.rx} ${RIM.cy} A ${RIM.rx} ${RIM.ry} 0 0 0 ${RIM.cx + RIM.rx} ${RIM.cy} L ${RIM.cx + RIM.rx} -20 L ${RIM.cx - RIM.rx} -20 Z" />
    </clipPath>
  </defs>
  <g clip-path="url(#${clipId})">
    <path class="sil" d="M 200 142 C 208 118 227 109 240 116 C 242 133 225 144 205 148 Z" />
    <path class="sil" d="M 176 140 C 160 117 166 95 185 89 C 201 100 198 123 188 141 Z" />
    <path class="lo nf" d="M 183 133 C 180 120 182 105 186 96" />
    <path class="lo nf" d="M 205 140 C 213 130 226 122 236 118" />
    <ellipse class="sil" cx="276" cy="156" rx="26" ry="26" />
    <path class="lo nf" d="M 262 146 C 270 140 282 140 290 146" />
    <ellipse cx="228" cy="174" rx="34" ry="34" />
    <path class="lo nf" d="M 228 144 L 228 156" />
    <path class="sil nf" d="M 228 150 C 218 141 208 141 202 145 M 228 150 C 238 141 248 141 254 145" />
    <ellipse class="sil" cx="158" cy="176" rx="44" ry="44" />
    <path class="lo nf" d="M 126 168 C 146 154 172 152 190 164" />
    <path class="lo nf" d="M 130 190 C 148 204 172 204 188 192" />
  </g>
`;

export function NutritionBasket({ className, label }) {
  const hostRef = useRef(null);
  const clipId = `basket-rim-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 400 320');
    svg.setAttribute('aria-hidden', 'true');
    svg.innerHTML = produce(clipId);
    host.append(svg);
    return () => svg.remove();
  }, [clipId]);

  return (
    <Basket
      ref={hostRef}
      className={className}
      intensity={0}
      play={false}
      style={{ pointerEvents: 'none' }}
      aria-label={label}
    />
  );
}
