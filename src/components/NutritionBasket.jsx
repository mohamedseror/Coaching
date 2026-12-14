// Nutrition empty state: the Hairline basket with a small market haul inside it.
//
// The haul is not a layer pasted over the figure. It is inserted into the
// basket's own <g>, between the floor plate and the near wire, so the basket
// paints over it in its natural order: the back wire and the floor sit behind
// the produce, the front mesh and the rim sit in front of it. That is what makes
// it read as *in* the basket instead of on top of it.
//
// It is also clipped to the rim opening, so nothing can escape the basket's
// silhouette: whatever pokes above the crop line is cut by the rim itself.
//
// The figure bakes its tilt into path data (there is no transform to read), so
// the haul is kept in step by measuring the rim ring on each redraw: the rim is
// a flat plane, so an affine fitted to its bounding box carries anything sitting
// on that plane along with it (mean error ~4 units in a 400-unit box).
//
// Drawn in the figure's 400x320 space, where the rim opening is an ellipse
// centred on (200, 135.5) with radii 132 / 68.5.

import { useEffect, useId, useRef } from 'react';
import { Basket } from '@lucasmarkes/hairline/react';

// Clipped a few units inside the rim so a tilted frame can never spill past the
// rim's outline.
const CROP = { cx: 200, cy: 135.5, rx: 128, ry: 64.5 };

const produce = (clipId) => `
  <defs>
    <clipPath id="${clipId}">
      <ellipse cx="${CROP.cx}" cy="${CROP.cy}" rx="${CROP.rx}" ry="${CROP.ry}" />
    </clipPath>
  </defs>
  <g clip-path="url(#${clipId})">
    <g transform="translate(0 32)">
      <!-- leaves at the back -->
      <path class="haul-leaf" d="M 206 132 C 198 118 200 104 210 96 C 219 106 216 122 212 133 Z" />
      <path class="haul-leaf" d="M 216 133 C 212 120 216 106 226 99 C 233 110 227 125 222 134 Z" />

      <!-- cabbage: footprint, body, then latitude arcs for the crown -->
      <ellipse class="haul-shadow" cx="150" cy="178" rx="35" ry="17.5" />
      <ellipse class="haul-cabbage" cx="150" cy="146" rx="37" ry="37" />
      <ellipse class="haul-line" cx="150" cy="160" rx="35" ry="10" />
      <ellipse class="haul-line" cx="150" cy="131" rx="26" ry="7.5" />

      <!-- carrot leaning out of the back right, tip toward the rim -->
      <path class="haul-carrot" d="M 296 126 C 283 146 264 170 250 190 C 271 166 292 142 308 118 Z" />
      <path class="haul-line" d="M 282.5 137.5 L 292.3 144.5 M 270.1 157.1 L 276.7 161.7 M 258.4 175 L 262.4 177.8" />
      <path class="haul-stem" d="M 301 123 C 299 111 293 103 285 99 M 303 121 C 303 109 307 101 314 96 M 302 122 C 306 113 313 107 322 105" />

      <!-- tomato at the front right, with a calyx -->
      <ellipse class="haul-shadow" cx="234" cy="186" rx="26" ry="13" />
      <ellipse class="haul-tomato" cx="234" cy="158" rx="27" ry="27" />
      <ellipse class="haul-line" cx="234" cy="169" rx="23" ry="7" />
      <path class="haul-stem" d="M 234 133 L 234 124 M 234 133 L 224 127 M 234 133 L 244 127 M 234 133 L 228 137 M 234 133 L 240 137" />
    </g>
  </g>
`;

export function NutritionBasket({ className, label }) {
  const hostRef = useRef(null);
  const clipId = `basket-rim-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;

    const group = host.querySelector('svg > g');
    if (!group) return undefined;

    // Capture the rim ring and the near wire before the insert shifts indices.
    const nearWire = group.children[2];
    const rim = group.children[3];

    const layer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    layer.innerHTML = produce(clipId);
    // After the floor plate, before the near wire: the basket paints over the haul.
    group.insertBefore(layer, nearWire);

    const shapes = layer.querySelector('g');
    let ring = rim;
    let rest = null;
    let frame = 0;

    const measure = (node) => {
      const box = node.getBBox();
      return { cx: box.x + box.width / 2, cy: box.y + box.height / 2, w: box.width, h: box.height };
    };

    const follow = () => {
      frame = 0;
      if (!ring || !ring.isConnected) {
        // The rim ring is two slots after the haul: near wire, then rim.
        ring = layer.nextElementSibling ? layer.nextElementSibling.nextElementSibling : null;
      }
      if (!ring) return;
      const now = measure(ring);
      if (!now.w || !now.h) return;
      if (!rest) {
        rest = now;
        shapes.removeAttribute('transform'); // keep the translate baked in the markup
        return;
      }
      const sx = now.w / rest.w;
      const sy = now.h / rest.h;
      const tx = now.cx - sx * rest.cx;
      const ty = now.cy - sy * rest.cy;
      shapes.setAttribute('transform', `matrix(${sx} 0 0 ${sy} ${tx} ${ty})`);
    };

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(follow);
    };

    const observer = new MutationObserver(schedule);
    const attach = (node) => {
      ring = node;
      rest = null;
      observer.observe(node, { attributes: true, attributeFilter: ['d'] });
      schedule();
    };
    const watch = () => {
      if (ring && ring.isConnected) return;
      // The rim ring is two slots after the haul: near wire, then rim.
      const next = layer.nextElementSibling ? layer.nextElementSibling.nextElementSibling : null;
      if (next) attach(next);
    };

    attach(rim);
    const retry = window.setInterval(watch, 250);

    return () => {
      window.clearInterval(retry);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      layer.remove();
    };
  }, [clipId]);

  return <Basket ref={hostRef} className={className} intensity={0.5} play aria-label={label} />;
}
