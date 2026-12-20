import StockChart from "@/components/StockChart";
import { saveSettings } from "../../actions";
import { DEFAULT_LEAD_DAYS, getPlanDefs } from "@/lib/data";
import { formatDate } from "@/lib/dates";
import { WEEKS, buildForecast, type Scenario } from "@/lib/forecast";

const eur = new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" });
const r1 = (n: number) => (Math.round(n * 10) / 10).toString();

export default async function Forecast({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const plans = await getPlanDefs();

  // What-if mix: ?p<planId>=<count> for each plan.
  const scenario: Scenario = plans
    .map((p) => ({ planName: p.name, count: Math.min(Math.max(Number.parseInt(sp[`p${p.id}`] ?? "", 10) || 0, 0), 500) }))
    .filter((s) => s.count > 0);

  const fc = await buildForecast(scenario);
  const total = fc.periods.reduce((s, p) => s + p.revenue, 0);
  const whatIf = fc.scenario.length > 0;
  const nameOf = (id: number) => fc.lots.find((l) => l.id === id)?.name ?? "";

  return (
    <>
      <h1>Forecast</h1>
      <p className="muted">
        The next {WEEKS} weeks from your current orders, stock and plans. It assumes no cancellations, and no restock in
        the stock chart. The restock plan below shows what to order and when.
      </p>
      {sp.saved && <div className="alert ok">Saved.</div>}

      <h2>What if…</h2>
      <form method="get" className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          Add new subscribers in any mix, all starting now. Everything below updates to show the impact.
        </p>
        <div className="inline">
          {plans.map((p) => (
            <label key={p.id} style={{ margin: 0 }}>
              + {p.name}
              <input name={`p${p.id}`} type="number" min={0} max={500} inputMode="numeric"
                defaultValue={sp[`p${p.id}`] ?? ""} placeholder="0" style={{ width: 80, display: "block" }} />
            </label>
          ))}
        </div>
        <div className="actions">
          <button className="sm" type="submit">Show impact</button>
          {whatIf && <a className="btn ghost sm" href="/forecast">Clear</a>}
        </div>
      </form>
      {whatIf && (
        <div className="alert warn">
          Showing {fc.scenario.map((s) => `+${s.count} ${s.plan.name}`).join(", ")}
          {fc.scenario.some((s) => s.plan.mode === "choice") ? ". Taster bags are spread evenly over the lots you hold" : ""}.
        </div>
      )}
      {fc.overbooked.length > 0 && (
        <div className="alert bad">
          <b>{whatIf ? "This mix overbooks your stock." : "Existing orders already need more than you hold."}</b>{" "}
          In the next 4 weeks you’d be short of: {fc.overbooked.map((o) => `${o.name} (${o.short} bag${o.short === 1 ? "" : "s"})`).join(", ")}.
        </div>
      )}

      <h2>{whatIf ? "Room left after your what-if" : "Room for more subscribers"}</h2>
      <p className="muted">
        <b>Can start now</b> = new subscribers you could begin delivering to within 4 weeks, using stock you hold that
        isn’t already promised{whatIf ? ", after your what-if" : ""}. <b>Can sustain</b> = how many more you could keep
        supplying every 4 weeks, based on how much you can import each cycle (set per lot on the Stock page).
        Each plan is counted on its own, but they draw on the same stock.
      </p>
      {fc.capacity.map((c) => (
        <div key={c.plan.id} className="card">
          <b>{c.plan.name}</b>
          <div className="muted">
            {c.plan.mode === "fixed" ? c.plan.items.map((i) => `${i.qty}× ${i.name}`).join(", ") : `${c.plan.bags} bags, customer’s choice of lots`}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <span>Can start now</span>
            <span><span className="big" style={{ color: c.now === 0 ? "var(--bad)" : "var(--ok)", fontSize: "1.4rem" }}>{c.now}</span> more</span>
          </div>
          {c.limiting && <div className="muted" style={{ textAlign: "right" }}>held back by {c.limiting}</div>}
          <div className="row" style={{ marginTop: 4 }}>
            <span>Can sustain every 4 weeks</span>
            <span>{c.sustained != null ? <><b style={{ fontSize: "1.2rem" }}>{c.sustained}</b> more</> : <span className="muted">not set</span>}</span>
          </div>
          {c.sustained == null && c.sustainedNote && <div className="muted">{c.sustainedNote}</div>}
        </div>
      ))}

      <h2>Projected stock by lot</h2>
      <div className="card">
        <StockChart lots={fc.lots} weeks={WEEKS} />
        <p className="muted" style={{ margin: "6px 0 0" }}>
          If you don’t restock. Below the red line you can’t fill deliveries on schedule.
        </p>
      </div>

      <h2>When each lot runs short</h2>
      {fc.lots.map((l) => (
        <div key={l.id} className="card">
          <div className="row">
            <b>{l.name}</b>
            {l.runOut ? <span className="badge bad">Short from {formatDate(l.runOut)}</span> : <span className="badge ok">Covered for {WEEKS} weeks</span>}
          </div>
          <div className="muted">{l.stock} in stock · {r1(l.committed)} needed in the next 4 weeks</div>
          {l.runOut && l.orderBy && (
            <div>Order by <b>{formatDate(l.orderBy)}</b> so it lands before then.</div>
          )}
          {l.runOut && l.behind && (
            <div style={{ color: "var(--bad)" }}>
              <b>Order now.</b> Your next monthly order{fc.restock[0] ? ` (${formatDate(fc.restock[0].orderDate)})` : ""} would land
              {l.lateDays > 0 ? ` ${l.lateDays} day${l.lateDays === 1 ? "" : "s"} after` : " just after"} you run short.
            </div>
          )}
          {l.planned > 0 && <div className="muted">Planned imports over {WEEKS} weeks: {l.planned} bags</div>}
        </div>
      ))}

      <h2>Restock plan</h2>
      <p className="muted">
        Ordering on day {fc.settings.importDay} of each month, with bags landing about {fc.settings.leadDays} days later.
        Each order covers demand until the next one arrives.
      </p>
      {fc.restock.length === 0 && <p className="muted">No monthly order falls inside the next {WEEKS} weeks.</p>}
      {fc.restock.map((o) => {
        const entries = Object.entries(o.qty);
        return (
          <div key={o.orderDate} className="card">
            <div className="row">
              <b>Order on {formatDate(o.orderDate)}</b>
              <span className="muted">lands ~{formatDate(o.arrival)}</span>
            </div>
            {entries.length === 0 && <div className="muted">Nothing needed for this one.</div>}
            {entries.map(([id, q]) => (
              <div key={id} className="row" style={{ padding: "2px 0" }}>
                <span>{nameOf(Number(id))}</span>
                <span>
                  <b>{q}</b> bags
                  {o.overSupply.includes(Number(id)) && <span className="badge warn" style={{ marginLeft: 6 }}>more than you can source</span>}
                </span>
              </div>
            ))}
          </div>
        );
      })}
      <details className="card">
        <summary><b>Restock settings</b> <span className="muted">· order day and delivery time</span></summary>
        <form action={saveSettings}>
          <label htmlFor="import_day">I place my restock order on day … of each month</label>
          <input id="import_day" name="import_day" type="number" min={1} max={28} defaultValue={fc.settings.importDay} />
          <label htmlFor="lead_days">Bags arrive … days after I order</label>
          <input id="lead_days" name="lead_days" type="number" min={0} max={120} defaultValue={fc.settings.leadDays} />
          <p className="muted">
            {fc.settings.leadDays === DEFAULT_LEAD_DAYS ? "14 days is a placeholder. " : ""}Set the real time from ordering in Hyderabad to the bags reaching you in Den Haag.
          </p>
          <div className="actions"><button className="sm" type="submit">Save</button></div>
        </form>
      </details>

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
