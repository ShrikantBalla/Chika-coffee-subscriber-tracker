import { addDays, formatDate, today } from "./dates";
import { getProducts, getUpcoming, packLine, stockAlerts } from "./data";
import { buildForecast } from "./forecast";

const HORIZON_DAYS = 90;

const esc = (s: string) =>
  s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** RFC 5545: lines are at most 75 octets; continuation lines start with a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let cur = "";
  let len = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (len + b > 75) {
      parts.push(cur);
      cur = " ";
      len = 1;
    }
    cur += ch;
    len += b;
  }
  parts.push(cur);
  return parts.join("\r\n");
}

const compact = (d: string) => d.replace(/-/g, "");

type Ev = { uid: string; date: string; title: string; description?: string; alarms: string[] };

function vevent(e: Ev, stamp: string): string[] {
  const lines = [
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compact(e.date)}`,
    `DTEND;VALUE=DATE:${compact(addDays(e.date, 1))}`,
    `SUMMARY:${esc(e.title)}`,
    "TRANSP:TRANSPARENT",
  ];
  if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
  for (const trigger of e.alarms) {
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.title)}`, `TRIGGER:${trigger}`, "END:VALARM");
  }
  lines.push("END:VEVENT");
  return lines;
}

export async function buildCalendar(): Promise<string> {
  const now = today();
  const horizon = addDays(now, HORIZON_DAYS);
  const [orders, products] = await Promise.all([getUpcoming(HORIZON_DAYS), getProducts()]);
  const events: Ev[] = [];

  for (const o of orders) {
    const overdue = o.next_delivery < now;
    const first = overdue ? now : o.next_delivery;
    const where = o.address ? `\n${o.address}` : "";
    const phone = o.phone ? `\n${o.phone}` : "";
    const base = `${packLine(o)}${where}${phone}`;

    events.push({
      uid: `order-${o.id}-${first}@chika-ops`,
      date: first,
      title: `${overdue ? "OVERDUE · " : ""}Deliver: ${o.customer_name}`,
      description: `${base}${o.cadence_days ? `\nDelivery #${o.deliveries_done + 1}` : ""}${overdue ? `\nWas due ${formatDate(o.next_delivery)}` : ""}`,
      // Evening before at 18:00 and morning of at 08:00 (all-day events start at 00:00).
      alarms: ["-PT6H", "PT8H"],
    });

    // Recurring: show the planned future deliveries too (no alarms, so it stays quiet).
    if (o.cadence_days) {
      let d = addDays(first, o.cadence_days);
      let n = o.deliveries_done + 2;
      while (d <= horizon) {
        events.push({
          uid: `order-${o.id}-${d}@chika-ops`,
          date: d,
          title: `Deliver: ${o.customer_name}`,
          description: `${base}\nDelivery #${n} (planned)`,
          alarms: [],
        });
        d = addDays(d, o.cadence_days);
        n++;
      }
    }
  }

  // Stock alerts show up as today's all-day events with a 09:00 notification.
  for (const a of stockAlerts(products)) {
    events.push({
      uid: `stock-${a.product.id}-${a.kind}-${now}@chika-ops`,
      date: now,
      title: `${a.kind === "shortfall" ? "SHORT" : "LOW"} stock: ${a.product.name}`,
      description: a.message,
      alarms: ["PT9H"],
    });
  }

  // Restock order days, with what to order.
  const fc = await buildForecast();
  for (const r of fc.restock) {
    const lines = fc.lots.filter((l) => r.qty[l.id]).map((l) => `${l.name}: ${r.qty[l.id]} bags`);
    if (!lines.length) continue;
    events.push({
      uid: `restock-${r.orderDate}@chika-ops`,
      date: r.orderDate,
      title: "Place restock order",
      description: `${lines.join("\n")}\nLands about ${formatDate(r.arrival)}`,
      alarms: ["-PT6H", "PT9H"],
    });
  }

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Chika Ops//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Chika Ops",
    "X-WR-TIMEZONE:Europe/Amsterdam",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...events.flatMap((e) => vevent(e, stamp)),
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
