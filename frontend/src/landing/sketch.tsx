import React from 'react';

/* Line engine for the landing page's spot icons. `sketch()` subdivides polylines, adds
   deterministic pencil wobble and smooths through Catmull-Rom. Every path carries pathLength="1"
   and sits in a data-draw group so the motion layer can animate stroke-dashoffset without
   measuring lengths. */

type Pt = [number, number];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function sketch(points: Pt[], seed = 1, wobble = 1.6, closed = false): string {
  const r = rng(seed);
  const pts: Pt[] = [];
  const src = closed ? [...points, points[0]] : points;
  for (let i = 0; i < src.length - 1; i++) {
    const [x0, y0] = src[i];
    const [x1, y1] = src[i + 1];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.max(1, Math.round(len / 28));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      pts.push([x0 + (x1 - x0) * t + (r() - 0.5) * wobble * 2, y0 + (y1 - y0) * t + (r() - 0.5) * wobble * 2]);
    }
  }
  pts.push(src[src.length - 1]);
  if (pts.length < 3) return `M${pts.map((p) => p.join(' ')).join('L')}`;
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1: Pt = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2: Pt = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

/* Small spot sketches (120 x 120). */
const ICONS: Record<string, Pt[][]> = {
  phone: [
    [[36, 14], [84, 14], [84, 106], [36, 106], [36, 14]],
    [[36, 28], [84, 28]],
    [[36, 92], [84, 92]],
    [[54, 99], [66, 99]],
    [[48, 48], [72, 48]],
    [[48, 60], [72, 60]],
    [[48, 72], [62, 72]],
  ],
  sync: [
    [[30, 60], [36, 40], [52, 28], [72, 26], [88, 36], [94, 50]],
    [[84, 44], [94, 50], [100, 40]],
    [[90, 60], [84, 80], [68, 92], [48, 94], [32, 84], [26, 70]],
    [[36, 76], [26, 70], [20, 80]],
  ],
  review: [
    [[22, 22], [78, 22], [78, 98], [22, 98], [22, 22]],
    [[32, 40], [68, 40]],
    [[32, 54], [68, 54]],
    [[32, 68], [54, 68]],
    [[70, 70], [84, 84], [100, 100]],
    [[62, 62], [78, 62], [78, 78], [62, 78], [62, 62]],
  ],
  pin: [
    [[60, 104], [40, 76], [34, 54], [44, 34], [60, 26], [76, 34], [86, 54], [80, 76], [60, 104]],
    [[60, 44], [52, 50], [52, 60], [60, 66], [68, 60], [68, 50], [60, 44]],
    [[20, 108], [100, 108]],
  ],
  lock: [
    [[30, 54], [90, 54], [90, 104], [30, 104], [30, 54]],
    [[42, 54], [42, 38], [50, 26], [70, 26], [78, 38], [78, 54]],
    [[60, 72], [60, 86]],
  ],
  doc: [
    [[30, 16], [72, 16], [92, 36], [92, 104], [30, 104], [30, 16]],
    [[72, 16], [72, 36], [92, 36]],
    [[42, 56], [80, 56]],
    [[42, 70], [80, 70]],
    [[42, 84], [66, 84]],
  ],
  cross: [
    [[30, 30], [90, 90]],
    [[90, 30], [30, 90]],
  ],
  check: [
    [[26, 62], [50, 86], [96, 34]],
  ],
};

export function SketchIcon({name, size = 72, className = ''}: {name: keyof typeof ICONS; size?: number; className?: string}) {
  const d = React.useMemo(() => ICONS[name].map((pl, i) => sketch(pl, 300 + i + name.length * 7, 1.2)), [name]);
  return (
    <svg className={'sketch-icon ' + className} width={size} height={size} viewBox="0 0 120 120" aria-hidden="true" focusable="false">
      <g data-draw={'icon-' + name}>
        {d.map((p, i) => (
          <path key={i} d={p} pathLength={1} strokeWidth="2.4" />
        ))}
      </g>
    </svg>
  );
}
