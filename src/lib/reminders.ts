import { daysBetween, relativeLabel, today } from "./dates";
import { getProducts, getUpcoming, packLine, stockAlerts } from "./data";
import { buildForecast } from "./forecast";

const REMINDER_DAYS = Number(process.env.REMINDER_DAYS) || 3;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function appUrl(): string | null {
  if (process.env.APP_URL) return process.env.APP_URL;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return null;
}

export type ReminderResult = {
  sent: string[]; // channels used
  skipped?: string; // why nothing was sent
  errors: string[];
  preview?: string;
};

export async function sendReminders(opts: { force?: boolean } = {}): Promise<ReminderResult> {
  const now = today();
  const [orders, products] = await Promise.all([getUpcoming(REMINDER_DAYS), getProducts()]);
  const alerts = stockAlerts(products);

  const lines: string[] = [];
  const html: string[] = [];

  if (orders.length) {
    lines.push("DELIVERIES");
    html.push("<h3>Deliveries</h3><ul>");
    for (const o of orders) {
      const when = relativeLabel(o.next_delivery, now);
      const n = o.cadence_days ? ` (delivery #${o.deliveries_done + 1})` : "";
      lines.push(`- ${when}: ${o.customer_name}${n} — ${packLine(o)}${o.address ? ` — ${o.address}` : ""}`);
      html.push(
        `<li><b>${esc(when)}</b>: ${esc(o.customer_name)}${esc(n)} — ${esc(packLine(o))}${
          o.address ? ` — ${esc(o.address)}` : ""
        }</li>`,
      );
    }
    html.push("</ul>");
  }

  if (alerts.length) {
    if (lines.length) lines.push("");
    lines.push("STOCK");
    html.push("<h3>Stock</h3><ul>");
    for (const a of alerts) {
      const tag = a.kind === "shortfall" ? "SHORT" : "LOW";
      lines.push(`- ${tag}: ${a.message}`);
      html.push(`<li><b>${tag}</b>: ${esc(a.message)}</li>`);
    }
    html.push("</ul>");
  }

  // Restock: an order day coming up, or a lot where even the next monthly order is too late.
  const fc = await buildForecast();
  const restockLines: string[] = [];
  for (const r of fc.restock) {
    const diff = daysBetween(now, r.orderDate);
    const parts = fc.lots.filter((l) => r.qty[l.id]).map((l) => `${l.name} ${r.qty[l.id]}`);
    if (diff >= 0 && diff <= REMINDER_DAYS && parts.length) {
      restockLines.push(`${relativeLabel(r.orderDate, now)}: place restock order: ${parts.join(", ")}`);
    }
  }
  for (const l of fc.lots) {
    if (l.runOut && l.behind) restockLines.push(`ORDER NOW: ${l.name} runs short from ${l.runOut}, before the next monthly order would land`);
  }
  if (restockLines.length) {
    if (lines.length) lines.push("");
    lines.push("RESTOCK");
    html.push("<h3>Restock</h3><ul>");
    for (const t of restockLines) {
      lines.push(`- ${t}`);
      html.push(`<li>${esc(t)}</li>`);
    }
    html.push("</ul>");
  }

  const url = appUrl();
  if (url) html.push(`<p><a href="${esc(url)}">Open Chika Ops</a></p>`);

  if (!lines.length && !opts.force) return { sent: [], skipped: "Nothing to report today.", errors: [] };
  if (!lines.length) lines.push("Nothing due and no stock alerts. All clear.");

  const restockN = restockLines.length;
  const dueSoon = orders.filter((o) => daysBetween(now, o.next_delivery) <= REMINDER_DAYS).length;
  const parts: string[] = [];
  if (dueSoon) parts.push(`${dueSoon} deliver${dueSoon === 1 ? "y" : "ies"} due`);
  if (alerts.length) parts.push(`${alerts.length} stock alert${alerts.length === 1 ? "" : "s"}`);
  if (restockN) parts.push("restock");
  const subject = `Chika: ${parts.join(" · ") || "all clear"}`;
  const text = lines.join("\n") + (url ? `\n\n${url}` : "");

  const result: ReminderResult = { sent: [], errors: [], preview: text };

  const emailTo = process.env.REMINDER_EMAIL;
  if (process.env.RESEND_API_KEY && emailTo) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.REMINDER_FROM || "Chika Ops <onboarding@resend.dev>",
          to: [emailTo],
          subject,
          text,
          html: `<div style="font-family:system-ui,sans-serif">${html.join("")}</div>`,
        }),
      });
      if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 200)}`);
      result.sent.push("email");
    } catch (e) {
      result.errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  if (process.env.NTFY_TOPIC) {
    try {
      const res = await fetch(`https://ntfy.sh/${encodeURIComponent(process.env.NTFY_TOPIC)}`, {
        method: "POST",
        headers: { Title: subject },
        body: text,
      });
      if (!res.ok) throw new Error(`ntfy ${res.status}`);
      result.sent.push("push");
    } catch (e) {
      result.errors.push(e instanceof Error ? e.message : String(e));
    }
  }

  if (!result.sent.length && !result.errors.length) {
    result.skipped = "No reminder channel configured (set RESEND_API_KEY + REMINDER_EMAIL and/or NTFY_TOPIC).";
  }
  return result;
}
