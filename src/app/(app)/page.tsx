import Link from "next/link";
import { headers } from "next/headers";
import { markDelivered, sendTestReminder } from "../actions";
import {
  FORECAST_DAYS, MIN_DELIVERIES, SLA_DAYS, getOrders, getProducts, getUpcoming, itemsSummary, stockAlerts, whatsappLink,
  type Order,
} from "@/lib/data";
import { daysBetween, formatDate, relativeLabel, today } from "@/lib/dates";
import { buildForecast } from "@/lib/forecast";

function DeliveryCard({ o, now, due }: { o: Order; now: string; due: boolean }) {
  const diff = daysBetween(now, o.next_delivery);
  const wa = whatsappLink(o.phone);
  const n = o.deliveries_done + 1;
  return (
    <div className="card">
      <div className="row">
        <div>
          <Link href={`/orders/${o.id}`}><b>{o.customer_name}</b></Link>{" "}
          <span className={`badge ${diff < 0 ? "bad" : diff <= 1 ? "warn" : ""}`}>{relativeLabel(o.next_delivery, now)}</span>{" "}
          <span className="badge">{o.channel === "cafe" ? "café" : "subscriber"}</span>
          <div style={{ marginTop: 4 }}>
            <span className="badge ok">Plan: {o.plan ?? "not set"}</span>
          </div>
          <div><b>Pack:</b> {itemsSummary(o)}</div>
          {o.deliveries_done === 0 && o.confirmed_on && (
            <div className="muted">Confirmed {formatDate(o.confirmed_on)} · {SLA_DAYS}-day delivery promise</div>
          )}
          {o.cadence_days && (
            <div className="muted">Delivery #{n}{n <= MIN_DELIVERIES && o.channel === "subscriber" ? ` of ${MIN_DELIVERIES} minimum` : ""}</div>
          )}
          {!due && <div className="muted">Not due yet · {formatDate(o.next_delivery)}</div>}
          {o.address && <div className="muted">{o.address}</div>}
        </div>
        <div className="inline">
          {wa && <a className="btn ghost sm" href={wa} target="_blank" rel="noreferrer">WhatsApp</a>}
          {due && (
            <form action={markDelivered}>
              <input type="hidden" name="id" value={o.id} />
              <button className="sm" type="submit">Mark delivered</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ reminder?: string }> }) {
  const { reminder } = await searchParams;
  const now = today();
  const [upcoming, products, active, fc] = await Promise.all([
    getUpcoming(FORECAST_DAYS), getProducts(), getOrders("active"), buildForecast(),
  ]);
  const alerts = stockAlerts(products);
  const bags = products.filter((p) => p.active).reduce((n, p) => n + Math.max(p.stock, 0), 0);
  const dueNow = upcoming.filter((o) => o.next_delivery <= now);
  const comingUp = upcoming.filter((o) => o.next_delivery > now);
  const host = (await headers()).get("host");
  const token = process.env.CALENDAR_TOKEN;
  const calendarUrl = token && host ? `https://${host}/api/calendar?token=${token}` : null;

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

      {fc.capacity.length > 0 && (
        <>
          <h2>Room for new subscribers</h2>
          <div className="card">
            {fc.capacity.map((c) => (
              <div key={c.plan.id} className="row" style={{ padding: "3px 0" }}>
                <span>{c.plan.name}</span>
                <span>
                  <b style={{ color: c.now === 0 ? "var(--bad)" : "var(--ok)" }}>{c.now}</b>
                  <span className="muted"> more{c.now === 0 && c.limiting ? ` · ${c.limiting}` : ""}</span>
                </span>
              </div>
            ))}
            <p className="muted" style={{ margin: "6px 0 0" }}>
              From stock not yet promised. One stock pool, so selling one plan reduces the others. <Link href="/forecast">Forecast →</Link>
            </p>
          </div>
        </>
      )}

      <h2>Deliver now</h2>
      {dueNow.length === 0 && <p className="muted">Nothing due today or overdue.</p>}
      {dueNow.map((o) => <DeliveryCard key={o.id} o={o} now={now} due />)}

      <h2>Coming up · next {FORECAST_DAYS} days</h2>
      {comingUp.length === 0 && <p className="muted">Nothing else scheduled. <Link href="/orders/new">Add an order</Link></p>}
      {comingUp.map((o) => <DeliveryCard key={o.id} o={o} now={now} due={false} />)}

      <h2>Reminders</h2>
      <details className="card">
        <summary><b>Calendar reminders</b> <span className="muted">· only needed to connect a new device</span></summary>
        {calendarUrl ? (
          <>
            <p className="muted">
              Subscribe once and every delivery and stock alert shows up in your Calendar app with notifications.
            </p>
            <a className="btn sm" href={calendarUrl.replace(/^https?:/, "webcal:")}>Subscribe in Calendar</a>
            <label htmlFor="cal">Or copy the link</label>
            <input id="cal" readOnly value={calendarUrl} />
          </>
        ) : (
          <p className="muted">Calendar reminders are off. Set CALENDAR_TOKEN to turn them on.</p>
        )}
      </details>
      <form action={sendTestReminder} style={{ marginTop: 10 }}>
        <button className="ghost sm" type="submit">Send me an email reminder now</button>
        <span className="muted"> · only works if email is set up</span>
      </form>
    </>
  );
}
