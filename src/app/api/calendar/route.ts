import { timingSafeEqual } from "node:crypto";
import { buildCalendar } from "@/lib/calendar";

export const dynamic = "force-dynamic";

// Private calendar feed: subscribe to it once in the iPad/iPhone Calendar app.
// Protected by a long secret in the URL (CALENDAR_TOKEN) instead of the login cookie,
// because the Calendar app can't sign in.
export async function GET(req: Request) {
  const expected = process.env.CALENDAR_TOKEN ?? "";
  const given = new URL(req.url).searchParams.get("token") ?? "";
  const ok =
    expected.length >= 24 && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("Not found", { status: 404 });

  return new Response(await buildCalendar(), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" },
  });
}
