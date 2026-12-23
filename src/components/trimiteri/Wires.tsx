'use client';

import { useEffect, useRef, useState } from 'react';
import css from './cases.module.css';

type Box = { l: number; r: number; t: number; b: number };
interface Line {
  d: string;
  /** Unde începe firul și unde se termină, cu direcția din care vine. */
  from: [number, number];
  to: [number, number];
  angle: number;
}

const TIP = 13;
const n = (...v: number[]) => v.map((x) => +x.toFixed(1)).join(' ');

/** Spre dreapta, de la o foaie la foaia de lângă ea. */
function across(m: Box, g: Box, inset: number, at: number): Line {
  const x0 = m.r + 7;
  const y0 = (m.t + m.b) / 2;
  const x = g.l + inset;
  const y = g.t + (g.b - g.t) * at;
  const k = Math.max(26, (x - x0) * 0.5);
  return { d: `M${n(x0, y0)}C${n(x0 + k, y0, x - k, y, x, y)}`, from: [x0, y0], to: [x, y], angle: 0 };
}

/** Pe marginea din dreapta, în jos (sau în sus) și înapoi: când foile stau una sub alta. */
function around(m: Box, g: Box, inset: number, edge: number): Line {
  const x0 = m.r + 7;
  const y0 = (m.t + m.b) / 2;
  const x = g.r - inset;
  const y = (g.t + g.b) / 2;
  const side = Math.max(edge, x + 24);
  const s = y > y0 ? 1 : -1;
  const c = Math.min(40, Math.abs(y - y0) / 2);
  return {
    d: `M${n(x0, y0)}C${n(x0 + (side - x0) * 0.6, y0, side, y0 + s * 4, side, y0 + s * c)}L${n(side, y - s * c)}C${n(side, y - s * 8, side - 12, y, x, y)}`,
    from: [x0, y0],
    to: [x, y],
    angle: Math.PI,
  };
}

/** De sus în jos, de la mai multe bilete în același loc. */
function down(m: Box, g: Box, offset: number): Line {
  const x0 = (m.l + m.r) / 2;
  const y0 = m.b;
  const x = (g.l + g.r) / 2 + offset;
  const y = g.t + 22;
  return { d: `M${n(x0, y0)}C${n(x0, y0 + 56, x, y - 70, x, y)}`, from: [x0, y0], to: [x, y], angle: Math.PI / 2 };
}

/**
 * Firele dintre foi, trase de la fiecare `[data-wire="from"]` la `[data-wire="to"]` din același chenar (care trebuie să
 * aibă `position: relative`). Se măsoară din pagină, ca să nimerească locul la orice lățime și orice mărime a textului;
 * fără JavaScript desenul rămâne întreg, doar fără fir.
 */
export default function Wires({ inset = 14, at = 0.5, drop = false, margin = 10, edge }: { inset?: number; at?: number; drop?: boolean; margin?: number; /** Pe unde se întoarce firul, ca parte din lățime (o trimitere la ea însăși). */ edge?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [lines, setLines] = useState<Line[]>([]);

  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return;
    const measure = () => {
      const o = box.getBoundingClientRect();
      const rect = (el: Element): Box => {
        const r = el.getBoundingClientRect();
        return { l: r.left - o.left, r: r.right - o.left, t: r.top - o.top, b: r.bottom - o.top };
      };
      const target = box.querySelector('[data-wire="to"]');
      if (!target) return;
      const g = rect(target);
      const from = [...box.querySelectorAll('[data-wire="from"]')].map(rect);
      setLines(
        from.map((m, i) => {
          if (!drop && g.l > m.r) return across(m, g, inset, at);
          if (drop && from.every((f) => Math.abs(f.t - m.t) < 60)) return down(m, g, (i - (from.length - 1) / 2) * 44);
          return around(m, g, edge ? inset : drop ? 34 : 24, edge ? o.width * edge : o.width - margin);
        }),
      );
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    void document.fonts?.ready.then(measure);
    return () => watch.disconnect();
  }, [inset, at, drop, margin, edge]);

  return (
    <svg ref={ref} aria-hidden className={css.wires}>
      {lines.map(({ d, from, to, angle }, i) => {
        const wing = (o: number) => n(to[0] - TIP * Math.cos(angle + o), to[1] - TIP * Math.sin(angle + o));
        return (
          <g key={i}>
            <path d={d} pathLength={1} className={css.run} />
            <circle cx={from[0]} cy={from[1]} r={4} />
            <path d={`M${wing(0.58)}L${n(...to)}L${wing(-0.58)}`} className={css.tip} />
          </g>
        );
      })}
    </svg>
  );
}
