const TZ = "Europe/Amsterdam";

/** Today's date (YYYY-MM-DD) in the Netherlands, regardless of server timezone. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

const toMs = (d: string) => Date.parse(`${d}T00:00:00Z`);

export function addDays(d: string, n: number): string {
  return new Date(toMs(d) + n * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toMs(to) - toMs(from)) / 86_400_000);
}

export function formatDate(d: string): string {
  return new Date(toMs(d)).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** "3 days overdue" | "Today" | "Tomorrow" | "Mon 4 Jan" */
export function relativeLabel(d: string, now: string): string {
  const diff = daysBetween(now, d);
  if (diff < 0) return `${-diff} day${diff === -1 ? "" : "s"} overdue`;
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return formatDate(d);
}

export const isDateString = (s: unknown): s is string =>
  typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s));
