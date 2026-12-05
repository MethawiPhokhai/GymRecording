import type { ProgressPoint } from '../types';

export function Sparkline({ points }: { points: ProgressPoint[] }) {
  const vols = points
    .map((p) => p.volume)
    .filter((v): v is number => v != null)
    .slice(-10);

  if (vols.length < 2) return null;

  const w = 88;
  const h = 26;
  const pad = 5;
  const lo = Math.min(...vols);
  const hi = Math.max(...vols);
  const span = hi - lo || 1;
  const xs = vols.map((_, i) => pad + (i * (w - 2 * pad)) / (vols.length - 1));
  const ys = vols.map((v) => h - pad - ((v - lo) / span) * (h - 2 * pad));
  const poly = xs.map((x, i) => `${x.toFixed(1)},${ys[i].toFixed(1)}`).join(' ');

  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
      <polyline
        points={poly}
        fill="none"
        stroke="#5e6ad2"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={xs[xs.length - 1].toFixed(1)}
        cy={ys[ys.length - 1].toFixed(1)}
        r="4"
        fill="#5e6ad2"
        stroke="#0f1014"
        strokeWidth="2"
      />
    </svg>
  );
}
