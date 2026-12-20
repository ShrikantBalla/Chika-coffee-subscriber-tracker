import { addDays, daysBetween, today } from "./dates";
import {
  SLA_DAYS, getOrders, getPlanDefs, getProducts, getSettings,
  type Order, type PlanDef, type Product, type Settings,
} from "./data";

export const WEEKS = 12;
const CYCLE = 28; // deliveries every 4 weeks
const EARLY_DELIVERIES = 3; // Early Brew price applies to the first 3 deliveries

type Delivery = { date: string; items: Map<number, number>; price: number | null; n: number };

export type Scenario = { planName: string; count: number }[];

export type LotForecast = {
  id: number;
  name: string;
  stock: number;
  committed: number; // needed by deliveries in the next 28 days (incl. what-if)
  available: number; // stock - committed, never below 0
  supply: number | null;
  cycleDemand: number; // bags per 4 weeks needed by recurring orders (incl. what-if)
  stockByWeek: number[]; // index 0 = now, 1..WEEKS = end of each week, assuming no restock
  runOut: string | null; // first delivery that can't be fully covered, with no restock
  orderBy: string | null; // latest order date (your monthly order day) that still lands in time
  behind: boolean; // true = even the next monthly order lands after the shortfall starts
  lateDays: number; // how many days after the shortfall the next monthly order would land
  planned: number; // bags to import over the horizon according to the restock plan
};

export type PlanCapacity = {
  plan: PlanDef;
  now: number; // new subscribers you could still start from unpromised stock
  limiting: string | null;
  sustained: number | null; // more subscribers you could keep supplying per 4-week cycle, null = not set
  sustainedNote: string | null;
};

export type RestockOrder = {
  orderDate: string;
  arrival: string;
  qty: Record<number, number>; // lot id -> bags to order
  overSupply: number[]; // lot ids where the quantity exceeds what you said you can source per cycle
};

export type Forecast = {
  now: string;
  settings: Settings;
  lots: LotForecast[];
  capacity: PlanCapacity[];
  overbooked: { name: string; short: number }[]; // lots where promised bags exceed stock in the next 4 weeks
  restock: RestockOrder[];
  periods: { label: string; deliveries: number; revenue: number }[];
  scenario: { plan: PlanDef; count: number }[];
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

/** Bags per delivery for `count` new subscribers of a plan. "Customer picks" plans are spread evenly over lots you hold. */
function scenarioItems(plan: PlanDef, count: number, lots: Product[]): Map<number, number> {
  const per = new Map<number, number>();
  if (plan.mode === "fixed") {
    for (const it of plan.items) per.set(it.product_id, it.qty);
  } else {
    const held = lots.filter((p) => p.stock > 0);
    for (const l of held) per.set(l.id, plan.bags / held.length);
  }
  return new Map([...per].map(([id, q]) => [id, q * count]));
}

function scenarioDeliveries(plan: PlanDef, count: number, lots: Product[], now: string, end: string): Delivery[] {
  const items = scenarioItems(plan, count, lots);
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

/* ---------- restock calendar ---------- */

const pad = (n: number) => String(n).padStart(2, "0");

/** Your monthly order dates (e.g. the 5th) from today through `end`. */
function orderDates(now: string, end: string, day: number): string[] {
  const out: string[] = [];
  let [y, m] = now.split("-").map(Number);
  for (let i = 0; i < 8; i++) {
    const d = `${y}-${pad(m)}-${pad(day)}`;
    if (d >= now && d <= end) out.push(d);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}

function latestOrderDateOnOrBefore(target: string, day: number): string {
  let d = target;
  for (let i = 0; i < 40; i++) {
    if (Number(d.slice(8, 10)) === day) return d;
    d = addDays(d, -1);
  }
  return d;
}

/* ---------- main ---------- */

export async function buildForecast(scenario: Scenario = []): Promise<Forecast> {
  const now = today();
  const end = addDays(now, WEEKS * 7);
  const [orders, products, planList, settings] = await Promise.all([
    getOrders("active"), getProducts(), getPlanDefs(), getSettings(),
  ]);
  const plans = new Map(planList.map((p) => [p.name, p]));
  const lots = products.filter((p) => p.active);

  const base = orders.flatMap((o) => schedule(o, now, end, plans));
  const scen: Forecast["scenario"] = [];
  const extra: Delivery[] = [];
  for (const s of scenario) {
    const plan = plans.get(s.planName);
    if (!plan || s.count <= 0) continue;
    scen.push({ plan, count: s.count });
    extra.push(...scenarioDeliveries(plan, s.count, lots, now, end));
  }
  const all = [...base, ...extra].sort((a, b) => a.date.localeCompare(b.date));

  // Commitments in the next 4 weeks (half-open window so a 28-day subscriber counts once).
  const cycleEnd = addDays(now, CYCLE);
  const committed = new Map<number, number>();
  for (const d of all) {
    if (d.date >= cycleEnd) continue;
    for (const [id, q] of d.items) committed.set(id, (committed.get(id) ?? 0) + q);
  }
  // Steady-state bags per 4-week cycle already needed by recurring orders (and the what-if).
  const cycleDemand = new Map<number, number>();
  for (const o of orders) {
    if (!o.cadence_days) continue;
    for (const i of o.items) cycleDemand.set(i.product_id, (cycleDemand.get(i.product_id) ?? 0) + (i.qty * CYCLE) / o.cadence_days);
  }
  for (const s of scen) {
    for (const [id, q] of scenarioItems(s.plan, s.count, lots)) cycleDemand.set(id, (cycleDemand.get(id) ?? 0) + q);
  }

  /* --- restock plan: order on your monthly day, bags land `leadDays` later --- */
  const arrivals = orderDates(now, end, settings.importDay)
    .map((orderDate) => ({ orderDate, arrival: addDays(orderDate, settings.leadDays) }))
    .filter((o) => o.arrival <= end);
  const restock: RestockOrder[] = arrivals.map((a) => ({ ...a, qty: {}, overSupply: [] }));
  const nextOrder = orderDates(now, addDays(now, 62), settings.importDay)[0] ?? null;

  const lotForecasts: LotForecast[] = lots.map((l) => {
    const weekly = new Array(WEEKS + 1).fill(0) as number[];
    let running = l.stock;
    let runOut: string | null = null;
    for (const d of all) {
      const q = d.items.get(l.id) ?? 0;
      if (!q) continue;
      const w = Math.max(1, Math.ceil(daysBetween(now, d.date) / 7));
      weekly[w] += q;
      running -= q;
      if (running < 0 && !runOut) runOut = d.date;
    }
    const stockByWeek = [l.stock];
    for (let w = 1; w <= WEEKS; w++) stockByWeek.push(stockByWeek[w - 1] - weekly[w]);

    // Restock quantities: just enough to cover demand until the next order lands (and any backlog).
    let planned = 0;
    let level = l.stock;
    const demandIn = (from: string, to: string | null) =>
      all.reduce((s, d) => (d.date >= from && (to === null || d.date < to) ? s + (d.items.get(l.id) ?? 0) : s), 0);
    if (arrivals.length) {
      level -= all.reduce((s, d) => (d.date < arrivals[0].arrival ? s + (d.items.get(l.id) ?? 0) : s), 0);
      arrivals.forEach((a, i) => {
        const need = demandIn(a.arrival, arrivals[i + 1]?.arrival ?? null);
        const q = Math.max(0, Math.ceil(need - level));
        if (q > 0) {
          restock[i].qty[l.id] = q;
          planned += q;
          if (l.monthly_supply != null && q > l.monthly_supply) restock[i].overSupply.push(l.id);
        }
        level = level + q - need;
      });
    }

    // When must the order go in so the bags land before the first shortfall?
    let orderBy: string | null = null;
    let behind = false;
    let lateDays = 0;
    if (runOut) {
      const latest = latestOrderDateOnOrBefore(addDays(runOut, -settings.leadDays), settings.importDay);
      if (latest >= now) orderBy = latest;
      else {
        behind = true;
        const next = nextOrder ?? addDays(now, 30);
        lateDays = Math.max(0, daysBetween(runOut, addDays(next, settings.leadDays)));
      }
    }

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
      orderBy,
      behind,
      lateDays,
      planned,
    };
  });

  const overbooked = lotForecasts
    .filter((l) => l.stock - l.committed < 0)
    .map((l) => ({ name: l.name, short: Math.ceil(l.committed - l.stock) }));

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
      if (missing.length) note = `Set “can source / 4 wks” on Stock for: ${missing.join(", ")}`;
      else sustained = fixedCapacity(plan, availSupply).n;
    } else {
      nowN = choiceCapacity(plan.bags, lotForecasts.map((l) => l.available));
      if (nowN === 0) limiting = "not enough different lots in stock";
      if (availSupply.size === 0) note = "Set “can source / 4 wks” on Stock to see this";
      else sustained = choiceCapacity(plan.bags, [...availSupply.values()]);
    }
    return { plan, now: nowN, limiting, sustained, sustainedNote: note };
  });

  // Revenue per 4-week block (subscriptions with a known plan price; cafés excluded). Incl. BTW.
  const periods = [0, 1, 2].map((i) => ({ label: `Weeks ${i * 4 + 1}–${i * 4 + 4}`, deliveries: 0, revenue: 0 }));
  for (const d of all) {
    const idx = Math.max(0, Math.min(2, Math.floor(daysBetween(now, d.date) / CYCLE)));
    periods[idx].deliveries += d.n;
    periods[idx].revenue += d.price ?? 0;
  }

  return { now, settings, lots: lotForecasts, capacity, overbooked, restock, periods, scenario: scen };
}
