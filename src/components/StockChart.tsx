const COLORS = ["#5b3a29", "#1f7a8c", "#d1861f", "#8a4f9e", "#2f6b3f", "#a52a2a"];
const DASH = ["", "7 3", "2 3", "9 3 2 3", "", "7 3"];

export default function StockChart({ lots, weeks }: { lots: { name: string; stockByWeek: number[] }[]; weeks: number }) {
  const W = 360, H = 210, L = 34, R = 8, T = 10, B = 24;
  const all = lots.flatMap((l) => l.stockByWeek);
  const max = Math.max(1, ...all);
  const min = Math.min(0, ...all);
  const x = (w: number) => L + ((W - L - R) * w) / weeks;
  const y = (v: number) => T + ((H - T - B) * (max - v)) / (max - min || 1);
  const ticks = [max, Math.round((max + min) / 2), min].filter((v, i, a) => a.indexOf(v) === i);

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Projected stock per lot over the next 12 weeks, assuming no restock">
        {min < 0 && <rect x={L} y={y(0)} width={W - L - R} height={y(min) - y(0)} fill="var(--bad-bg)" />}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" />
            <text x={L - 4} y={y(t) + 4} fontSize="10" textAnchor="end" fill="var(--muted)">{t}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--bad)" strokeDasharray="4 3" />
        {[0, 4, 8, 12].filter((w) => w <= weeks).map((w) => (
          <text key={w} x={x(w)} y={H - 6} fontSize="10" textAnchor={w === weeks ? "end" : "middle"} fill="var(--muted)">{w === 0 ? "now" : `wk ${w}`}</text>
        ))}
        {lots.map((l, i) => (
          <polyline
            key={l.name}
            fill="none"
            stroke={COLORS[i % COLORS.length]}
            strokeWidth="2.2"
            strokeDasharray={DASH[i % DASH.length]}
            points={l.stockByWeek.map((v, w) => `${x(w)},${y(v)}`).join(" ")}
          />
        ))}
      </svg>
      <div className="legend">
        {lots.map((l, i) => (
          <span key={l.name}>
            <i style={{ borderTopColor: COLORS[i % COLORS.length], borderTopStyle: DASH[i % DASH.length] ? "dashed" : "solid" }} />
            {l.name}
          </span>
        ))}
      </div>
    </>
  );
}
