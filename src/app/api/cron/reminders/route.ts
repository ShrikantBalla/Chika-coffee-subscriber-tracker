import { timingSafeEqual } from "node:crypto";
import { sendReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";

// Vercel Cron calls this daily with "Authorization: Bearer $CRON_SECRET".
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret ?? ""}`;
  const ok = !!secret && given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
  if (!ok) return new Response("Unauthorized", { status: 401 });

  const result = await sendReminders();
  return Response.json({ ...result, preview: undefined });
}
