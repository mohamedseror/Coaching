// Nutrition empty state: the Hairline basket with a small market haul sitting in
// it.
//
// The produce is a second <svg> appended inside the figure's own element, so it
// shares the figure's viewBox, palette variables and stroke weight. Because the
// figure bakes its tilt into path data (there is no transform to read), the
// produce layer is kept in step by measuring the rim ring each time the figure
// redraws it: the rim is a flat plane, so an affine fitted to its bounding box
// carries anything sitting on that plane along with it (mean error ~4 units in a
// 400-unit box, which the eye reads as one object).
//
// Drawn in the figure's 400x320 space. The rim ellipse is centred on (200, 135.5)
// with radii 132 / 68.5, so anything resting on the basket's floor is squashed by
// 68.5 / 132 - that ratio is what gives the produce its footing. Produce is
// clipped by the rim's near edge, so it sits in the cup instead of on top of it.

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
    <g transform="translate(0 32)">
      <!-- leaves at the back -->
      <path class="sil" d="M 206 132 C 198 118 200 104 210 96 C 219 106 216 122 212 133 Z" />
      <path class="sil" d="M 216 133 C 212 120 216 106 226 99 C 233 110 227 125 222 134 Z" />

      <!-- cabbage: footprint, body, then latitude arcs for the crown -->
      <ellipse class="nf lo" cx="150" cy="178" rx="35" ry="17.5" />
      <ellipse class="sil" cx="150" cy="146" rx="37" ry="37" />
      <ellipse class="nf lo" cx="150" cy="160" rx="35" ry="10" />
      <ellipse class="nf lo" cx="150" cy="131" rx="26" ry="7.5" />

      <!-- carrot leaning out of the back right, tip toward the rim -->
      <path class="sil" d="M 296 126 C 283 146 264 170 250 190 C 271 166 292 142 308 118 Z" />
      <path class="lo nf" d="M 282.5 137.5 L 292.3 144.5 M 270.1 157.1 L 276.7 161.7 M 258.4 175 L 262.4 177.8" />
      <path class="lo nf" d="M 301 123 C 299 111 293 103 285 99 M 303 121 C 303 109 307 101 314 96 M 302 122 C 306 113 313 107 322 105" />

      <!-- tomato at the front right, with a calyx -->
      <ellipse class="nf lo" cx="234" cy="186" rx="26" ry="13" />
      <ellipse class="sil" cx="234" cy="158" rx="27" ry="27" />
      <ellipse class="nf lo" cx="234" cy="169" rx="23" ry="7" />
      <path class="sil nf" d="M 234 133 L 234 124 M 234 133 L 224 127 M 234 133 L 244 127 M 234 133 L 228 137 M 234 133 L 240 137" />
    </g>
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
    // Over the basket, not under it: the floor plate is an opaque cream shape, so
    // anything painted under the figure loses its feet. The rim clip below stops
    // the haul at the near edge, which is where the front rim would occlude it.
    host.append(svg);

    const layer = svg.querySelector('g');
    // The figure's own svg — the one that isn't this layer. It paints over us.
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

    return () => {
      window.clearInterval(retry);
      if (frame) cancelAnimationFrame(frame);
      observer.disconnect();
      svg.remove();
    };
  }, [clipId]);

  return <Basket ref={hostRef} className={className} intensity={0.5} play aria-label={label} />;
}
