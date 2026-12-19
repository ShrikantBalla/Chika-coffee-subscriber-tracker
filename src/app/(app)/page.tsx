import Link from "next/link";
import { markDelivered, sendTestReminder } from "../actions";
import { FORECAST_DAYS, MIN_DELIVERIES, getOrders, getProducts, getUpcoming, itemsSummary, stockAlerts, whatsappLink } from "@/lib/data";
import { daysBetween, relativeLabel, today } from "@/lib/dates";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ reminder?: string }> }) {
  const { reminder } = await searchParams;
  const now = today();
  const [upcoming, products, active] = await Promise.all([getUpcoming(FORECAST_DAYS), getProducts(), getOrders("active")]);
  const alerts = stockAlerts(products);
  const bags = products.filter((p) => p.active).reduce((n, p) => n + Math.max(p.stock, 0), 0);

  return (
    <>
      <h1>Today</h1>

      {reminder && <div className="alert ok">Reminder: {reminder}</div>}

      <div className="stats">
        <div className="card"><b>{active.filter((o) => o.channel === "subscriber").length}</b><span className="muted">subscribers</span></div>
        <div className="card"><b>{active.filter((o) => o.channel === "cafe").length}</b><span className="muted">cafés</span></div>
        <div className="card"><b>{bags}</b><span className="muted">bags in stock</span></div>
      </div>

      {alerts.length > 0 && (
        <>
          <h2>Stock alerts</h2>
          {alerts.map((a) => (
            <div key={a.product.id} className={`alert ${a.kind === "shortfall" ? "bad" : "warn"}`}>{a.message}</div>
          ))}
          <p className="muted"><Link href="/inventory">Update stock →</Link></p>
        </>
      )}

      <h2>Deliveries · next {FORECAST_DAYS} days</h2>
      {upcoming.length === 0 && <p className="muted">Nothing scheduled. <Link href="/orders/new">Add an order</Link></p>}
      {upcoming.map((o) => {
        const diff = daysBetween(now, o.next_delivery);
        const wa = whatsappLink(o.phone);
        const n = o.deliveries_done + 1;
        return (
          <div key={o.id} className="card">
            <div className="row">
              <div>
                <Link href={`/orders/${o.id}`}><b>{o.customer_name}</b></Link>{" "}
                <span className={`badge ${diff < 0 ? "bad" : diff <= 1 ? "warn" : ""}`}>{relativeLabel(o.next_delivery, now)}</span>{" "}
                <span className="badge">{o.channel === "cafe" ? "café" : "subscriber"}</span>
                <div className="muted">{itemsSummary(o)}</div>
                {o.cadence_days && (
                  <div className="muted">Delivery #{n}{n <= MIN_DELIVERIES && o.channel === "subscriber" ? ` of ${MIN_DELIVERIES} minimum` : ""}</div>
                )}
                {o.address && <div className="muted">{o.address}</div>}
              </div>
              <div className="inline">
                {wa && <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
                <form action={markDelivered}>
                  <input type="hidden" name="id" value={o.id} />
                  <button className="sm" type="submit">Delivered</button>
                </form>
              </div>
            </div>
          </div>
        );
      })}

      <h2>Reminders</h2>
      <form action={sendTestReminder}>
        <button className="ghost sm" type="submit">Send me a reminder now</button>
        <span className="muted"> · automatic digest every morning</span>
      </form>
    </>
  );
}
