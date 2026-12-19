"use client";

import { useState } from "react";

function dueLabel(confirmed: string, days: number): string {
  const t = Date.parse(`${confirmed}T00:00:00Z`);
  if (Number.isNaN(t)) return "";
  return new Date(t + days * 86_400_000).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export default function ConfirmedOn({ defaultValue, days, showDue }: { defaultValue: string; days: number; showDue: boolean }) {
  const [value, setValue] = useState(defaultValue);
  return (
    <>
      <label htmlFor="confirmed_on">Order confirmed on (date of the WhatsApp order)</label>
      <input id="confirmed_on" name="confirmed_on" type="date" required value={value} onChange={(e) => setValue(e.target.value)} />
      {showDue && (
        <p className="muted" style={{ marginTop: 6 }}>
          Deliver by <b style={{ color: "var(--ink)" }}>{dueLabel(value, days) || "…"}</b> ({days}-day delivery promise, set automatically)
        </p>
      )}
    </>
  );
}
