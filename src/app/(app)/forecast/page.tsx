import StockChart from "@/components/StockChart";
import { getPlanDefs } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { WEEKS, buildForecast } from "@/lib/forecast";

const eur = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
const r1 = (n: number) => (Math.round(n * 10) / 10).toString();

export default async function Forecast({ searchParams }: { searchParams: Promise<{ plan?: string; add?: string }> }) {
  const sp = await searchParams;
  const add = Math.min(Math.max(Number.parseInt(sp.add ?? "", 10) || 0, 0), 500);
  const plans = await getPlanDefs();
  const fc = await buildForecast(sp.plan && add > 0 ? { planName: sp.plan, count: add } : null);
  const total = fc.periods.reduce((s, p) => s + p.revenue, 0);

  return (
    <>
      <h1>Forecast</h1>
      <p className="muted">
        Next {WEEKS} weeks from your current orders, stock and plans. Assumes no restock and no cancellations
        unless you add a what-if below.
      </p>

      <h2>What if…</h2>
      <form method="get" className="card inline">
        <span>Add</span>
        <input name="add" type="number" min={0} max={500} defaultValue={add || ""} placeholder="10" aria-label="Number of new subscribers" />
        <select name="plan" defaultValue={sp.plan ?? plans[0]?.name} style={{ width: "auto" }} aria-label="Plan">
          {plans.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <span>subscribers, starting now</span>
        <button className="sm" type="submit">Show</button>
        {fc.scenario && <a className="btn ghost sm" href="/forecast">Clear</a>}
      </form>
      {fc.scenario && (
        <div className="alert warn">
          Showing {fc.scenario.count} extra {fc.scenario.plan.name} subscriber{fc.scenario.count === 1 ? "" : "s"}
          {fc.scenario.plan.mode === "choice" ? " (assuming bags spread evenly over the lots you hold)" : ""}.
        </div>
      )}

      <h2>How many more can you take?</h2>
      {fc.capacity.map((c) => (
        <div key={c.plan.id} className="card">
          <div className="row">
            <div>
              <b>{c.plan.name}</b>
              <div className="muted">
                {c.plan.mode === "fixed" ? c.plan.items.map((i) => `${i.qty}× ${i.name}`).join(", ") : `${c.plan.bags} bags, customer’s choice`}
              </div>
            </div>
            <div style={{ textAlign: "right" }}>
              <span className="big" style={{ color: c.now === 0 ? "var(--bad)" : "var(--ok)" }}>{c.now}</span>
              <div className="muted">right now</div>
            </div>
          </div>
          {c.limiting && <div className="muted">Limited by: {c.limiting}</div>}
          <div className="muted">
            Sustainable per 4-week cycle: {c.sustained != null ? <b style={{ color: "var(--ink)" }}>{c.sustained}</b> : c.sustainedNote}
          </div>
        </div>
      ))}
      <p className="muted">
        “Right now” uses bags on hand minus what existing orders need in the next 4 weeks. It is one shared pool: the
        numbers overlap, so selling one plan reduces the others. “Sustainable” uses how many bags of each lot you can source
        per cycle, minus what current subscribers already take.
      </p>

      <h2>Projected stock by lot</h2>
      <div className="card">
        <StockChart lots={fc.lots} weeks={WEEKS} />
        <p className="muted" style={{ margin: "6px 0 0" }}>Below the red line you can’t fill the deliveries on schedule.</p>
      </div>

      <h2>Runway and what to import</h2>
      {fc.lots.map((l) => (
        <div key={l.id} className="card">
          <div className="row">
            <b>{l.name}</b>
            {l.runOut ? <span className="badge bad">Short from {formatDate(l.runOut)}</span> : <span className="badge ok">Covered for {WEEKS} weeks</span>}
          </div>
          <div className="muted">
            {l.stock} in stock · {r1(l.committed)} needed in the next 4 weeks ·{" "}
            {l.restock > 0 ? <b style={{ color: "var(--bad)" }}>import {l.restock} more to cover {WEEKS} weeks</b> : "no import needed"}
          </div>
        </div>
      ))}

      <h2>Revenue from subscriptions</h2>
      <div className="card scroll">
        <table className="t">
          <thead><tr><th>Period</th><th>Deliveries</th><th>Revenue</th></tr></thead>
          <tbody>
            {fc.periods.map((p) => (
              <tr key={p.label}><td>{p.label}</td><td>{r1(p.deliveries)}</td><td>{eur.format(p.revenue)}</td></tr>
            ))}
            <tr><td><b>Total</b></td><td /><td><b>{eur.format(total)}</b></td></tr>
          </tbody>
        </table>
        <p className="muted" style={{ margin: "8px 0 0" }}>
          Incl. BTW. Subscriptions only: café orders and orders without a matching plan price aren’t counted. Early Brew
          price for each subscriber’s first 3 deliveries, standard price after.
        </p>
      </div>

      <h2>Week by week</h2>
      <details className="card">
        <summary><b>Projected stock table</b></summary>
        <div className="scroll">
          <table className="t">
            <thead>
              <tr><th>Lot</th>{Array.from({ length: WEEKS + 1 }, (_, w) => <th key={w}>{w === 0 ? "now" : `w${w}`}</th>)}</tr>
            </thead>
            <tbody>
              {fc.lots.map((l) => (
                <tr key={l.id}>
                  <td>{l.name}</td>
                  {l.stockByWeek.map((v, w) => <td key={w} className={v < 0 ? "neg" : ""}>{r1(v)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
