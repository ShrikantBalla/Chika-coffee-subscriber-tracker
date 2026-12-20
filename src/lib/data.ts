import { q } from "./db";
import { addDays, today } from "./dates";

export const MIN_DELIVERIES = 3; // founding-member minimum
export const DEFAULT_CADENCE = 28;
export const SLA_DAYS = Number(process.env.DELIVERY_SLA_DAYS) || 7; // promised max days from order confirmation to first delivery
export const FORECAST_DAYS = Number(process.env.FORECAST_DAYS) || 14;

export type Product = {
  id: number;
  name: string;
  stock: number;
  reorder_level: number;
  active: boolean;
  monthly_supply: number | null; // bags you can source per 4-week cycle
  committed: number; // bags promised to deliveries within the forecast window
};

export type Order = {
  id: number;
  customer_name: string;
  channel: "subscriber" | "cafe";
  phone: string | null;
  address: string | null;
  cadence_days: number | null;
  next_delivery: string;
  deliveries_done: number;
  status: "active" | "paused" | "completed" | "cancelled";
  notes: string | null;
  confirmed_on: string | null;
  plan: string | null;
  items: { product_id: number; name: string; qty: number }[];
};

const ORDER_SELECT = `
  select o.id, o.customer_name, o.channel, o.phone, o.address, o.cadence_days,
         o.next_delivery::text as next_delivery, o.deliveries_done, o.status, o.notes, o.confirmed_on::text as confirmed_on, o.plan,
         coalesce(json_agg(json_build_object('product_id', p.id, 'name', p.name, 'qty', oi.qty)
                  order by p.name) filter (where p.id is not null), '[]') as items
  from orders o
  left join order_items oi on oi.order_id = o.id
  left join products p on p.id = oi.product_id
`;

export async function getProducts(): Promise<Product[]> {
  const horizon = addDays(today(), FORECAST_DAYS);
  return q<Product>(
    `select p.id, p.name, p.stock, p.reorder_level, p.active, p.monthly_supply,
            coalesce((select sum(oi.qty) from order_items oi join orders o on o.id = oi.order_id
                      where oi.product_id = p.id and o.status = 'active' and o.next_delivery <= $1::date), 0)::int as committed
     from products p order by p.active desc, p.name`,
    [horizon],
  );
}

export async function getOrders(status?: string): Promise<Order[]> {
  const where = status && status !== "all" ? "where o.status = $1" : "";
  return q<Order>(
    `${ORDER_SELECT} ${where} group by o.id order by o.next_delivery, o.id`,
    where ? [status] : [],
  );
}

export async function getOrder(id: number): Promise<Order | null> {
  const rows = await q<Order>(`${ORDER_SELECT} where o.id = $1 group by o.id`, [id]);
  return rows[0] ?? null;
}

export async function getUpcoming(days: number): Promise<Order[]> {
  const horizon = addDays(today(), days);
  return q<Order>(
    `${ORDER_SELECT} where o.status = 'active' and o.next_delivery <= $1::date
     group by o.id order by o.next_delivery, o.id`,
    [horizon],
  );
}

export type Movement = { id: number; name: string; delta: number; reason: string; created_at: string };

export async function getMovements(limit = 15): Promise<Movement[]> {
  return q<Movement>(
    `select m.id, p.name, m.delta, m.reason, to_char(m.created_at at time zone 'Europe/Amsterdam', 'DD Mon HH24:MI') as created_at
     from stock_movements m join products p on p.id = m.product_id
     order by m.id desc limit $1`,
    [limit],
  );
}

export type StockAlert = { product: Product; kind: "low" | "shortfall"; message: string };

export function stockAlerts(products: Product[]): StockAlert[] {
  const out: StockAlert[] = [];
  for (const p of products) {
    if (!p.active) continue;
    if (p.committed > p.stock) {
      out.push({
        product: p,
        kind: "shortfall",
        message: `${p.name}: ${p.stock} in stock, ${p.committed} needed for deliveries in the next ${FORECAST_DAYS} days (short by ${p.committed - p.stock})`,
      });
    } else if (p.stock <= p.reorder_level) {
      out.push({
        product: p,
        kind: "low",
        message: `${p.name}: ${p.stock} left (reorder level ${p.reorder_level})`,
      });
    }
  }
  return out;
}

export type PlanDef = {
  id: number;
  name: string;
  price: number | null; // Early Brew rate (first 3 deliveries), incl. BTW
  standard_price: number | null; // regular rate afterwards, incl. BTW
  bags: number;
  mode: "fixed" | "choice"; // fixed = set bags per lot, choice = customer picks lots
  active: boolean;
  items: { product_id: number; name: string; qty: number }[];
};

export async function getPlanDefs(includeInactive = false): Promise<PlanDef[]> {
  return q<PlanDef>(
    `select p.id, p.name, p.price::float8 as price, p.standard_price::float8 as standard_price, p.bags, p.mode, p.active,
            coalesce(json_agg(json_build_object('product_id', pr.id, 'name', pr.name, 'qty', pi.qty)
                     order by pr.name) filter (where pr.id is not null), '[]') as items
     from plans p
     left join plan_items pi on pi.plan_id = p.id
     left join products pr on pr.id = pi.product_id
     ${includeInactive ? "" : "where p.active"}
     group by p.id order by p.price nulls last, p.name`,
  );
}

export const itemsSummary = (o: Order) => o.items.map((i) => `${i.qty}× ${i.name}`).join(", ") || "No items";

/** What to pack, with the plan first so the wrong box doesn't go out. */
export const packLine = (o: Order) => `${o.plan ? `[${o.plan}] ` : ""}${itemsSummary(o)}`;

export const whatsappLink = (phone: string | null) => {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "").replace(/^00/, "");
  return digits ? `https://wa.me/${digits}` : null;
};

/* ---------- Restock settings ---------- */

export type Settings = { importDay: number; leadDays: number };
export const DEFAULT_IMPORT_DAY = 5; // you place the restock order on this day of each month
export const DEFAULT_LEAD_DAYS = 14; // ASSUMPTION: days from placing the order to bags arriving in Den Haag

export async function getSettings(): Promise<Settings> {
  const rows = await q<{ key: string; value: string }>("select key, value from settings");
  const m = new Map(rows.map((r) => [r.key, r.value]));
  const day = Number.parseInt(m.get("import_day") ?? "", 10);
  const lead = Number.parseInt(m.get("lead_days") ?? "", 10);
  return {
    importDay: Number.isFinite(day) ? Math.min(Math.max(day, 1), 28) : DEFAULT_IMPORT_DAY,
    leadDays: Number.isFinite(lead) ? Math.min(Math.max(lead, 0), 120) : DEFAULT_LEAD_DAYS,
  };
}
