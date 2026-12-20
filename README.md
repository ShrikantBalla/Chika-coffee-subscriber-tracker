# Chika Ops

A small private tool to track orders (subscribers and cafés), keep inventory per lot, and get a daily reminder of upcoming deliveries and stock problems. One user, one password.

**Stack:** Next.js on Vercel · Postgres (Neon) · Vercel Cron for the daily reminder · Resend (email) and/or ntfy (phone push).

## What it does

- **Today**: deliveries due in the next 14 days (overdue highlighted), stock alerts, one-tap **Delivered**, WhatsApp tap-to-chat link.
- **Orders**: subscriber or café, with the **subscription plan** (required, shown on every delivery card, reminder and calendar event so the right box gets packed), recurring (default every 28 days) or one-off, bags per lot, status (active / paused / completed / cancelled).
- **Delivery promise**: when you create an order you enter the date it was confirmed on WhatsApp (default today). The first delivery date is calculated automatically as that date + 7 days (set `DELIVERY_SLA_DAYS` to change). Editing an order lets you reschedule explicitly.
- **Stock**: current bags per lot, restock or correct with a +/− box, reorder level per lot, log of recent movements.
- **Today** separates **Deliver now** (due today or overdue, with a *Mark delivered* button) from **Coming up** (not due yet, no button). To record an early shipment, open the order and use *Mark delivered now*.
- **Plans**: your website plans (Taster, Regular, Reserve) with prices and contents. Picking a plan on a new order fills in the right bags, warns if the pack doesn't match the plan, and warns if the order would overbook a lot.
- **Room for new subscribers** (Today + Forecast): how many more of each plan you can take from stock that isn't already promised, and, once you enter how many bags of each lot you can source per 4 weeks on the Stock page, how many you can sustain per cycle.
- **Forecast**: next 12 weeks of stock by lot (chart and table), when each lot runs short and the **latest order date** that still lands in time, a **restock plan** (what to order on your monthly order day, default the 5th, with an assumed 14-day delivery time you should set to the real figure under *Restock settings*), subscription revenue per 4 weeks (incl. BTW, Early Brew price for the first 3 deliveries), and a **what-if with any mix** of Taster / Regular / Reserve that updates capacity, stock, restock and revenue together. Restock order days also appear in the calendar feed and the email digest.
- **Delivered** = stock goes down automatically, delivery count goes up, and the next delivery date moves forward by the cadence (from the later of the scheduled date and today, so a late delivery doesn't leave the next one already overdue). One-offs become *completed*.
- **Alerts**: a lot is **low** when stock ≤ its reorder level, and **short** when bags promised to deliveries in the next 14 days exceed stock.
- **Calendar reminders** (no extra accounts): set `CALENDAR_TOKEN`, then tap **Subscribe in Calendar** on the Today page. Deliveries for the next 90 days appear as all-day events (recurring ones projected ahead), with a notification at 18:00 the evening before and 08:00 on the day. Stock alerts appear as events today with a 09:00 notification. Apple refreshes subscribed calendars on its own schedule, so changes can take a while to appear.
- **Email digest** (optional): with Resend configured, every morning one digest with deliveries due in the next 3 days (including overdue) plus any stock alerts. Nothing to report means no message.

Tables are created automatically on first load, and your four lots are seeded (Bababudangiri White Honey, Bababudangiri Black Honey, Malnad District Robusta, Coorg Forest) with stock 0.

## Deploy (about 10 minutes)

1. **Put the code on GitHub** and import the repo in Vercel (New Project). No build settings needed.
2. **Add a database:** in your Vercel project go to *Storage → Create → Neon (Postgres)* and connect it to the project. This adds `DATABASE_URL` automatically.
3. **Add environment variables** (Project → Settings → Environment Variables; see `.env.example`):

   | Variable | Value |
   |---|---|
   | `APP_PASSWORD` | your login password (long passphrase) |
   | `SESSION_SECRET` | `openssl rand -hex 32` |
   | `CRON_SECRET` | `openssl rand -hex 32` (Vercel sends it to the cron job automatically) |
   | `CALENDAR_TOKEN` | `openssl rand -hex 32`: secret in your private calendar link |
   | `RESEND_API_KEY` + `REMINDER_EMAIL` | optional email digest: free account at resend.com; email is your Resend sign-up address |
   | `NTFY_TOPIC` | optional: phone push via the ntfy app |

4. **Redeploy**, open the site, sign in, then tap **Subscribe in Calendar** on the Today page (and **Send me an email reminder now** if you set up email).

## Good to know

- **Access:** every page and action requires the signed session cookie (30 days). The only open routes are the cron endpoint (needs `CRON_SECRET`) and the calendar feed (needs `CALENDAR_TOKEN` in its link; change the variable to revoke the old link). Search engines are told to stay away.
- **Timing:** `vercel.json` runs the digest at 06:00 UTC (07:00 winter / 08:00 summer in the Netherlands). On Vercel's Hobby plan a daily cron can fire any time within that hour.
- **Stock can go negative** if you mark something delivered that you hadn't stocked. That is deliberate, so the shortfall stays visible instead of being hidden.
- **Moving over from the old tracker:** there's no import; re-enter active subscribers once via *Orders → New order*.
- **Local dev:** copy `.env.example` to `.env.local`, point `DATABASE_URL` at any Postgres, `npm install && npm run dev`.
