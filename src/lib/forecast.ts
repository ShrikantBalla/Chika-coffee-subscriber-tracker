import { addDays, daysBetween, today } from "./dates";
import { SLA_DAYS, getOrders, getPlanDefs, getProducts, type Order, type PlanDef, type Product } from "./data";

export const WEEKS = 12;
const CYCLE = 28; // deliveries every 4 weeks
const EARLY_DELIVERIES = 3; // Early Brew price applies to the first 3 deliveries

type Delivery = { date: string; items: Map<number, number>; price: number | null; n: number };

export type LotForecast = {
  id: number;
  name: string;
  stock: number;
  committed: number; // promised to deliveries in the next 28 days
  available: number; // stock - committed, never below 0
  supply: number | null;
  cycleDemand: number; // bags per 4 weeks already needed by recurring orders
  stockByWeek: number[]; // index 0 = now, 1..WEEKS = end of each week, assuming no restock
  runOut: string | null; // first delivery that can't be fully covered
  restock: number; // bags to import to cover the whole horizon
};

export type PlanCapacity = {
  plan: PlanDef;
  now: number; // new subscribers you can start right now from on-hand stock
  limiting: string | null;
  sustained: number | null; // per 4-week cycle from sourcing capacity, null = not set
  sustainedNote: string | null;
};

export type Forecast = {
  now: string;
  lots: LotForecast[];
  capacity: PlanCapacity[];
  periods: { label: string; deliveries: number; revenue: number }[];
  scenario: { plan: PlanDef; count: number } | null;
};

/* ---------- capacity maths ---------- */

function fixedCapacity(plan: PlanDef, avail: Map<number, number>) {
  let best = Infinity;
  let limiting: string | null = null;
  for (const it of plan.items) {
    const c = Math.floor(Math.max(avail.get(it.product_id) ?? 0, 0) / it.qty);
    if (c < best) {
      best = c;
      limiting = it.name;
    }
  }
  return { n: best === Infinity ? 0 : best, limiting };
}

/** Customers each pick `bags` different lots. Largest m such that every lot is used at most min(avail, m) times. */
function choiceCapacity(bags: number, avails: number[]): number {
  const a = avails.map((x) => Math.max(Math.floor(x), 0));
  const total = a.reduce((s, x) => s + x, 0);
  let best = 0;
  for (let m = 1; m * bags <= total; m++) {
    const usable = a.reduce((s, x) => s + Math.min(x, m), 0);
    if (usable >= bags * m) best = m;
    else break;
  }
  return best;
}

/* ---------- schedules ---------- */

function priceFor(plan: PlanDef | undefined, k: number): number | null {
  if (!plan || plan.price == null) return null;
  return k <= EARLY_DELIVERIES ? plan.price : (plan.standard_price ?? plan.price);
}

function schedule(o: Order, now: string, end: string, plans: Map<string, PlanDef>): Delivery[] {
  const out: Delivery[] = [];
  const items = new Map(o.items.map((i) => [i.product_id, i.qty]));
  const plan = o.channel === "subscriber" && o.plan ? plans.get(o.plan) : undefined;
  let d = o.next_delivery < now ? now : o.next_delivery; // overdue = needed now
  let k = o.deliveries_done + 1;
  while (d <= end) {
    out.push({ date: d, items, price: priceFor(plan, k), n: 1 });
    if (!o.cadence_days) break;
    d = addDays(d, o.cadence_days);
    k++;
  }
  return out;
}

function scenarioDeliveries(plan: PlanDef, count: number, products: Product[], now: string, end: string): Delivery[] {
  const per = new Map<number, number>();
  if (plan.mode === "fixed") {
    for (const it of plan.items) per.set(it.product_id, it.qty);
  } else {
    // Customers pick their own lots: assume an even spread over lots you currently hold.
    const lots = products.filter((p) => p.active && p.stock > 0);
    for (const l of lots) per.set(l.id, plan.bags / lots.length);
  }
  const items = new Map([...per].map(([id, q]) => [id, q * count]));
  const out: Delivery[] = [];
  let d = addDays(now, SLA_DAYS);
  let k = 1;
  while (d <= end) {
    const p = priceFor(plan, k);
    out.push({ date: d, items, price: p == null ? null : p * count, n: count });
    d = addDays(d, CYCLE);
    k++;
  }
  return out;
}

/* ---------- main ---------- */

export async function buildForecast(scenario?: { planName: string; count: number } | null): Promise<Forecast> {
  const now = today();
  const end = addDays(now, WEEKS * 7);
  const [orders, products, planList] = await Promise.all([getOrders("active"), getProducts(), getPlanDefs()]);
  const plans = new Map(planList.map((p) => [p.name, p]));
  const lots = products.filter((p) => p.active);

  const base = orders.flatMap((o) => schedule(o, now, end, plans));
  let all = base;
  let scen: Forecast["scenario"] = null;
  const sp = scenario ? plans.get(scenario.planName) : undefined;
  if (scenario && sp && scenario.count > 0) {
    scen = { plan: sp, count: scenario.count };
    all = [...base, ...scenarioDeliveries(sp, scenario.count, lots, now, end)];
  }
  all.sort((a, b) => a.date.localeCompare(b.date));

  // Commitments in the next cycle (baseline only) -> what is left to promise to new subscribers.
  const cycleEnd = addDays(now, CYCLE);
  const committed = new Map<number, number>();
  for (const d of base) {
    if (d.date >= cycleEnd) continue; // half-open window, so a 28-day subscriber counts once per cycle
    for (const [id, q] of d.items) committed.set(id, (committed.get(id) ?? 0) + q);
  }
  // Recurring demand per 4-week cycle (steady state).
  const cycleDemand = new Map<number, number>();
  for (const o of orders) {
    if (!o.cadence_days) continue;
    for (const i of o.items) cycleDemand.set(i.product_id, (cycleDemand.get(i.product_id) ?? 0) + (i.qty * CYCLE) / o.cadence_days);
  }

  const lotForecasts: LotForecast[] = lots.map((l) => {
    const weekly = new Array(WEEKS + 1).fill(0) as number[];
    let running = l.stock;
    let runOut: string | null = null;
    let total = 0;
    for (const d of all) {
      const q = d.items.get(l.id) ?? 0;
      if (!q) continue;
      const w = Math.max(1, Math.ceil(daysBetween(now, d.date) / 7));
      weekly[w] += q;
      total += q;
      running -= q;
      if (running < 0 && !runOut) runOut = d.date;
    }
    const stockByWeek = [l.stock];
    for (let w = 1; w <= WEEKS; w++) stockByWeek.push(stockByWeek[w - 1] - weekly[w]);
    const com = committed.get(l.id) ?? 0;
    return {
      id: l.id,
      name: l.name,
      stock: l.stock,
      committed: com,
      available: Math.max(l.stock - com, 0),
      supply: l.monthly_supply,
      cycleDemand: cycleDemand.get(l.id) ?? 0,
      stockByWeek,
      runOut,
      restock: Math.max(0, Math.ceil(total - l.stock)),
    };
  });

  const availNow = new Map(lotForecasts.map((l) => [l.id, l.available]));
  const availSupply = new Map(
    lotForecasts.filter((l) => l.supply != null).map((l) => [l.id, Math.max((l.supply ?? 0) - l.cycleDemand, 0)]),
  );

  const capacity: PlanCapacity[] = planList.map((plan) => {
    let nowN: number;
    let limiting: string | null = null;
    let sustained: number | null = null;
    let note: string | null = null;

    if (plan.mode === "fixed") {
      const f = fixedCapacity(plan, availNow);
      nowN = f.n;
      limiting = f.limiting;
      const missing = plan.items.filter((i) => !availSupply.has(i.product_id)).map((i) => i.name);
      if (missing.length) note = `Set “sourcing per 4 weeks” on Stock for: ${missing.join(", ")}`;
      else sustained = fixedCapacity(plan, availSupply).n;
    } else {
      nowN = choiceCapacity(plan.bags, lotForecasts.map((l) => l.available));
      if (nowN === 0) limiting = "not enough lots in stock";
      if (availSupply.size === 0) note = "Set “sourcing per 4 weeks” on Stock to see this";
      else sustained = choiceCapacity(plan.bags, [...availSupply.values()]);
    }
    return { plan, now: nowN, limiting, sustained, sustainedNote: note };
  });

  // Revenue per 4-week block (subscriptions with a known plan price; cafés excluded). Incl. BTW.
  const periods = [0, 1, 2].map((i) => ({ label: `Weeks ${i * 4 + 1}–${i * 4 + 4}`, deliveries: 0, revenue: 0 }));
  for (const d of all) {
    const idx = Math.min(2, Math.floor(daysBetween(now, d.date) / CYCLE));
    periods[Math.max(0, idx)].deliveries += d.n;
    periods[Math.max(0, idx)].revenue += d.price ?? 0;
  }

  return { now, lots: lotForecasts, capacity, periods, scenario: scen };
}
