import { Pool, type PoolClient } from "pg";

const g = globalThis as unknown as { __pool?: Pool; __ready?: Promise<void> };

function pool(): Pool {
  if (!g.__pool) {
    const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    g.__pool = new Pool({ connectionString: url, max: 3, idleTimeoutMillis: 10_000 });
  }
  return g.__pool;
}

const SCHEMA = `
create table if not exists products (
  id serial primary key,
  name text not null unique,
  stock int not null default 0,
  reorder_level int not null default 3,
  active boolean not null default true
);
create table if not exists orders (
  id serial primary key,
  customer_name text not null,
  channel text not null default 'subscriber' check (channel in ('subscriber','cafe')),
  phone text,
  address text,
  cadence_days int,
  next_delivery date not null,
  deliveries_done int not null default 0,
  status text not null default 'active' check (status in ('active','paused','completed','cancelled')),
  notes text,
  created_at timestamptz not null default now()
);
alter table orders add column if not exists confirmed_on date;
alter table orders add column if not exists plan text;
create table if not exists order_items (
  order_id int not null references orders(id) on delete cascade,
  product_id int not null references products(id),
  qty int not null check (qty > 0),
  primary key (order_id, product_id)
);
create table if not exists stock_movements (
  id serial primary key,
  product_id int not null references products(id),
  delta int not null,
  reason text not null,
  order_id int references orders(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table products add column if not exists monthly_supply int;
create table if not exists plans (
  id serial primary key,
  name text not null unique,
  price numeric(8,2),
  standard_price numeric(8,2),
  bags int not null default 1,
  mode text not null default 'fixed' check (mode in ('fixed','choice')),
  active boolean not null default true
);
create table if not exists plan_items (
  plan_id int not null references plans(id) on delete cascade,
  product_id int not null references products(id),
  qty int not null check (qty > 0),
  primary key (plan_id, product_id)
);
create table if not exists settings (
  key text primary key,
  value text not null
);
create index if not exists orders_next_idx on orders (status, next_delivery);
`;

const SEED = `
insert into products (name) values
  ('Bababudangiri White Honey'),
  ('Bababudangiri Black Honey'),
  ('Malnad District Robusta'),
  ('Coorg Forest')
on conflict (name) do nothing;
`;

// Plans as shown on the website (prices incl. BTW; Early Brew rate for the first 3 deliveries, standard after).
const SEED_PLANS = `
insert into plans (name, price, standard_price, bags, mode) values
  ('Taster', 8.90, 10.50, 2, 'choice'),
  ('Regular', 12.75, 15.00, 3, 'fixed'),
  ('Reserve', 16.50, 19.50, 4, 'fixed')
on conflict (name) do nothing;
insert into plan_items (plan_id, product_id, qty)
  select pl.id, pr.id, 1 from plans pl, products pr
  where pl.name = 'Regular' and pr.name in ('Bababudangiri White Honey','Bababudangiri Black Honey','Malnad District Robusta')
on conflict do nothing;
insert into plan_items (plan_id, product_id, qty)
  select pl.id, pr.id, 1 from plans pl, products pr
  where pl.name = 'Reserve' and pr.name in ('Bababudangiri White Honey','Bababudangiri Black Honey','Malnad District Robusta','Coorg Forest')
on conflict do nothing;
`;

async function init(): Promise<void> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    // Transaction-level lock: safe with pooled connections and concurrent cold starts.
    await c.query("select pg_advisory_xact_lock(727001)");
    await c.query(SCHEMA);
    const { rows } = await c.query("select count(*)::int as n from products");
    if (rows[0].n === 0) await c.query(SEED);
    const pl = await c.query("select count(*)::int as n from plans");
    if (pl.rows[0].n === 0) await c.query(SEED_PLANS);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}

function ready(): Promise<void> {
  if (!g.__ready) {
    g.__ready = init().catch((e) => {
      g.__ready = undefined; // allow retry on next request
      throw e;
    });
  }
  return g.__ready;
}

export async function q<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  await ready();
  const r = await pool().query(text, params);
  return r.rows as T[];
}

export async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  await ready();
  const c = await pool().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
