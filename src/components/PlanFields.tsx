"use client";

import { useState } from "react";

export type PlanLite = { name: string; mode: "fixed" | "choice"; bags: number; items: Record<number, number> };
export type LotLite = { id: number; name: string };

export default function PlanFields({
  plans,
  lots,
  defaultPlan,
  defaultQty,
  available,
}: {
  plans: PlanLite[];
  lots: LotLite[];
  defaultPlan: string;
  defaultQty: Record<number, number>;
  /** Bags left to promise per lot after existing orders. Only passed when creating an order. */
  available?: Record<number, number>;
}) {
  const [plan, setPlan] = useState(defaultPlan);
  const [qty, setQty] = useState<Record<number, number>>(defaultQty);
  const def = plans.find((p) => p.name === plan);
  const options = defaultPlan && !plans.some((p) => p.name === defaultPlan) ? [defaultPlan] : [];

  function choose(name: string) {
    setPlan(name);
    const d = plans.find((p) => p.name === name);
    if (d) setQty(Object.fromEntries(lots.map((l) => [l.id, d.mode === "fixed" ? (d.items[l.id] ?? 0) : 0])));
  }

  const total = lots.reduce((s, l) => s + (qty[l.id] || 0), 0);
  const warnings: { text: string; bad: boolean }[] = [];

  if (def && total > 0) {
    if (def.mode === "fixed") {
      const differs = lots.some((l) => (qty[l.id] || 0) !== (def.items[l.id] ?? 0));
      if (differs) warnings.push({ text: `This differs from the standard ${def.name} pack. Check before shipping.`, bad: false });
    } else if (total !== def.bags) {
      warnings.push({ text: `${def.name} includes ${def.bags} bags per delivery, you entered ${total}.`, bad: false });
    }
  }
  if (def?.mode === "choice" && total === 0) {
    warnings.push({ text: `${def.name}: the customer picks ${def.bags} lots. Enter their choice below.`, bad: false });
  }
  if (available) {
    for (const l of lots) {
      const need = qty[l.id] || 0;
      const have = Math.max(available[l.id] ?? 0, 0);
      if (need > have) {
        warnings.push({
          text: `Overbooking risk: ${l.name}, ${have} bag${have === 1 ? "" : "s"} left to promise after existing orders, this order needs ${need}.`,
          bad: true,
        });
      }
    }
  }

  return (
    <>
      <label htmlFor="plan">Subscription plan</label>
      <select id="plan" name="plan" required value={plan} onChange={(e) => choose(e.target.value)}>
        <option value="" disabled>Choose a plan…</option>
        {plans.map((p) => (
          <option key={p.name} value={p.name}>{p.name}</option>
        ))}
        {options.map((o) => (
          <option key={o} value={o}>{o}</option>
        ))}
        <option value="Custom">Custom / café</option>
      </select>
      {def && (
        <p className="muted" style={{ marginTop: 6 }}>
          {def.mode === "fixed"
            ? `${def.name}: ${lots.filter((l) => def.items[l.id]).map((l) => `${def.items[l.id]}× ${l.name}`).join(", ")}`
            : `${def.name}: ${def.bags} bags, customer’s choice of lots`}
        </p>
      )}

      <label>Bags per delivery</label>
      <div className="items">
        {lots.map((l) => (
          <div key={l.id} style={{ display: "contents" }}>
            <label htmlFor={`qty_${l.id}`}>{l.name}</label>
            <input
              id={`qty_${l.id}`}
              name={`qty_${l.id}`}
              type="number"
              min={0}
              value={qty[l.id] ?? 0}
              onChange={(e) => setQty({ ...qty, [l.id]: Number.parseInt(e.target.value, 10) || 0 })}
            />
          </div>
        ))}
      </div>
      {warnings.map((w, i) => (
        <div key={i} className={`alert ${w.bad ? "bad" : "warn"}`} style={{ marginTop: 10 }}>{w.text}</div>
      ))}
    </>
  );
}
