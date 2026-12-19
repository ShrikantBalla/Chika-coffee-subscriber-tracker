# Chika Ops

A small private tool to track orders (subscribers and cafés), keep inventory per lot, and get a daily reminder of upcoming deliveries and stock problems. One user, one password.

**Stack:** Next.js on Vercel · Postgres (Neon) · Vercel Cron for the daily reminder · Resend (email) and/or ntfy (phone push).

## What it does

- **Today**: deliveries due in the next 14 days (overdue highlighted), stock alerts, one-tap **Delivered**, WhatsApp tap-to-chat link.
- **Orders**: subscriber or café, recurring (default every 28 days) or one-off, bags per lot, status (active / paused / completed / cancelled).
- **Stock**: current bags per lot, restock or correct with a +/− box, reorder level per lot, log of recent movements.
- **Delivered** = stock goes down automatically, delivery count goes up, and the next delivery date moves forward by the cadence (from the later of the scheduled date and today, so a late delivery doesn't leave the next one already overdue). One-offs become *completed*.
- **Alerts**: a lot is **low** when stock ≤ its reorder level, and **short** when bags promised to deliveries in the next 14 days exceed stock.
- **Reminders**: every morning, one digest with deliveries due in the next 3 days (including overdue) plus any stock alerts. Nothing to report means no message.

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
   | `RESEND_API_KEY` + `REMINDER_EMAIL` | free account at resend.com; email is your Resend sign-up address |
   | `NTFY_TOPIC` | optional: install the ntfy app, subscribe to a long random topic name, use the same name here |

4. **Redeploy**, open the site, sign in, then tap **Send me a reminder now** on the Today page to confirm the reminder channel works.

## Good to know

- **Access:** every page and action requires the signed session cookie (30 days). The only open route is the cron endpoint, which needs `CRON_SECRET`. Search engines are told to stay away.
- **Timing:** `vercel.json` runs the digest at 06:00 UTC (07:00 winter / 08:00 summer in the Netherlands). On Vercel's Hobby plan a daily cron can fire any time within that hour.
- **Stock can go negative** if you mark something delivered that you hadn't stocked. That is deliberate, so the shortfall stays visible instead of being hidden.
- **Moving over from the old tracker:** there's no import; re-enter active subscribers once via *Orders → New order*.
- **Local dev:** copy `.env.example` to `.env.local`, point `DATABASE_URL` at any Postgres, `npm install && npm run dev`.
