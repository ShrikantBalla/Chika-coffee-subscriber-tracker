"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { destroySession, requireAuth } from "@/lib/auth";
import { q, tx } from "@/lib/db";
import { addDays, isDateString, today } from "@/lib/dates";
import { SLA_DAYS } from "@/lib/data";
import { sendReminders } from "@/lib/reminders";

const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const int = (fd: FormData, k: string, fallback = 0) => {
  const n = Number.parseInt(str(fd, k), 10);
  return Number.isFinite(n) ? n : fallback;
};
const refresh = () => revalidatePath("/", "layout");

export async function logout() {
  await destroySession();
  redirect("/login");
}

/* ---------- Orders ---------- */

export async function saveOrder(fd: FormData) {
  await requireAuth();
  const id = int(fd, "id") || null;
  const back = id ? `/orders/${id}` : "/orders/new";
  const fail = (msg: string) => redirect(`${back}?error=${encodeURIComponent(msg)}`);

  const name = str(fd, "customer_name");
  const channel = str(fd, "channel") === "cafe" ? "cafe" : "subscriber";
  const recurring = str(fd, "kind") !== "one-off";
  const cadence = recurring ? Math.min(Math.max(int(fd, "cadence_days", 28), 1), 365) : null;
  const plan = str(fd, "plan").slice(0, 60);
  const confirmed = str(fd, "confirmed_on") || today();
  // New orders: delivery is due SLA_DAYS after confirmation. Editing an order lets you reschedule explicitly.
  const next = id ? str(fd, "next_delivery") : isDateString(confirmed) ? addDays(confirmed, SLA_DAYS) : "";
  const status = ["active", "paused", "completed", "cancelled"].includes(str(fd, "status")) ? str(fd, "status") : "active";

  if (!name) fail("Customer name is required.");
  if (!plan) fail("Enter the subscription plan, so the right goods get packed.");
  if (!isDateString(confirmed)) fail("Pick a valid confirmation date.");
  if (!isDateString(next)) fail("Pick a valid next-delivery date.");

  const items: [number, number][] = [];
  for (const [key, val] of fd.entries()) {
    if (!key.startsWith("qty_")) continue;
    const qty = Number.parseInt(String(val), 10);
    if (qty > 0) items.push([Number(key.slice(4)), qty]);
  }
  if (!items.length) fail("Add at least one item.");

  const savedId = await tx(async (c) => {
    let oid = id;
    const vals = [name, channel, str(fd, "phone") || null, str(fd, "address") || null, cadence, next, status, str(fd, "notes") || null, plan, confirmed];
    if (oid) {
      await c.query(
        `update orders set customer_name=$1, channel=$2, phone=$3, address=$4, cadence_days=$5,
           next_delivery=$6, status=$7, notes=$8, plan=$9, confirmed_on=$10 where id=$11`,
        [...vals, oid],
      );
      await c.query("delete from order_items where order_id=$1", [oid]);
    } else {
      const r = await c.query(
        `insert into orders (customer_name, channel, phone, address, cadence_days, next_delivery, status, notes, plan, confirmed_on)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id`,
        vals,
      );
      oid = r.rows[0].id as number;
    }
    for (const [pid, qty] of items) {
      await c.query("insert into order_items (order_id, product_id, qty) values ($1,$2,$3)", [oid, pid, qty]);
    }
    return oid;
  });

  refresh();
  redirect(`/orders?saved=${savedId}`);
}

export async function markDelivered(fd: FormData) {
  await requireAuth();
  const id = int(fd, "id");
  const now = today();

  await tx(async (c) => {
    const { rows } = await c.query("select status, cadence_days from orders where id=$1 for update", [id]);
    if (!rows[0] || rows[0].status !== "active") return; // double-click / stale page: do nothing

    await c.query(
      `insert into stock_movements (product_id, delta, reason, order_id)
       select product_id, -qty, 'delivery', order_id from order_items where order_id=$1`,
      [id],
    );
    await c.query(
      `update products p set stock = p.stock - oi.qty
       from order_items oi where oi.order_id=$1 and oi.product_id = p.id`,
      [id],
    );
    // Recurring: next date = later of (scheduled, today) + cadence, so a late delivery doesn't leave the next one already overdue.
    await c.query(
      `update orders set
         deliveries_done = deliveries_done + 1,
         next_delivery = case when cadence_days is null then next_delivery
                              else greatest(next_delivery, $2::date) + cadence_days end,
         status = case when cadence_days is null then 'completed' else status end
       where id=$1`,
      [id, now],
    );
  });

  refresh();
}

export async function deleteOrder(fd: FormData) {
  await requireAuth();
  await q("delete from orders where id=$1", [int(fd, "id")]);
  refresh();
  redirect("/orders");
}

/* ---------- Inventory ---------- */

export async function updateProduct(fd: FormData) {
  await requireAuth();
  const id = int(fd, "id");
  const delta = int(fd, "delta");
  const reorder = Math.max(int(fd, "reorder_level", 3), 0);
  const supplyRaw = str(fd, "monthly_supply");
  const supply = supplyRaw === "" ? null : Math.max(Number.parseInt(supplyRaw, 10) || 0, 0);

  await tx(async (c) => {
    await c.query("update products set reorder_level=$1, monthly_supply=$2 where id=$3", [reorder, supply, id]);
    if (delta !== 0) {
      await c.query("update products set stock = stock + $1 where id=$2", [delta, id]);
      await c.query("insert into stock_movements (product_id, delta, reason) values ($1,$2,$3)", [
        id,
        delta,
        str(fd, "reason") || (delta > 0 ? "restock" : "adjustment"),
      ]);
    }
  });
  refresh();
}

export async function addProduct(fd: FormData) {
  await requireAuth();
  const name = str(fd, "name");
  if (!name) return;
  const stock = Math.max(int(fd, "stock"), 0);
  await tx(async (c) => {
    const r = await c.query(
      "insert into products (name, stock, reorder_level) values ($1,$2,$3) on conflict (name) do update set active = true returning id",
      [name, stock, Math.max(int(fd, "reorder_level", 3), 0)],
    );
    if (stock > 0) {
      await c.query("insert into stock_movements (product_id, delta, reason) values ($1,$2,'initial stock')", [r.rows[0].id, stock]);
    }
  });
  refresh();
}

export async function toggleProduct(fd: FormData) {
  await requireAuth();
  await q("update products set active = not active where id=$1", [int(fd, "id")]);
  refresh();
}

/* ---------- Reminders ---------- */

export async function sendTestReminder() {
  await requireAuth();
  const r = await sendReminders({ force: true });
  const msg = r.errors.length
    ? `Failed: ${r.errors.join("; ")}`
    : r.sent.length
      ? `Sent via ${r.sent.join(" + ")}`
      : (r.skipped ?? "Nothing sent");
  redirect(`/?reminder=${encodeURIComponent(msg)}`);
}

/* ---------- Plans ---------- */

const money = (fd: FormData, k: string) => {
  const raw = str(fd, k).replace(",", ".");
  if (raw === "") return null;
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};

export async function savePlan(fd: FormData) {
  await requireAuth();
  const id = int(fd, "id") || null;
  const name = str(fd, "name").slice(0, 40);
  const mode = str(fd, "mode") === "choice" ? "choice" : "fixed";
  const items: [number, number][] = [];
  for (const [key, val] of fd.entries()) {
    if (!key.startsWith("qty_")) continue;
    const qty = Number.parseInt(String(val), 10);
    if (qty > 0) items.push([Number(key.slice(4)), qty]);
  }
  const bags = mode === "fixed" ? items.reduce((s, [, q]) => s + q, 0) : Math.max(int(fd, "bags", 1), 1);
  const fail = (m: string) => redirect(`/plans?error=${encodeURIComponent(m)}`);
  if (!name) fail("Plan name is required.");
  if (mode === "fixed" && !items.length) fail("A fixed plan needs at least one lot with bags.");

  try {
    await tx(async (c) => {
      let pid = id;
      if (pid) {
        const old = await c.query("select name from plans where id=$1", [pid]);
        await c.query("update plans set name=$1, price=$2, standard_price=$3, bags=$4, mode=$5 where id=$6", [
          name, money(fd, "price"), money(fd, "standard_price"), bags, mode, pid,
        ]);
        // Orders refer to the plan by name, so keep them in step when it is renamed.
        if (old.rows[0] && old.rows[0].name !== name) await c.query("update orders set plan=$1 where plan=$2", [name, old.rows[0].name]);
        await c.query("delete from plan_items where plan_id=$1", [pid]);
      } else {
        const r = await c.query("insert into plans (name, price, standard_price, bags, mode) values ($1,$2,$3,$4,$5) returning id", [
          name, money(fd, "price"), money(fd, "standard_price"), bags, mode,
        ]);
        pid = r.rows[0].id as number;
      }
      if (mode === "fixed") {
        for (const [prod, qty] of items) await c.query("insert into plan_items (plan_id, product_id, qty) values ($1,$2,$3)", [pid, prod, qty]);
      }
    });
  } catch (e) {
    if (e instanceof Error && /unique/i.test(e.message)) fail("A plan with that name already exists.");
    throw e;
  }
  refresh();
  redirect("/plans?saved=1");
}

export async function togglePlan(fd: FormData) {
  await requireAuth();
  await q("update plans set active = not active where id=$1", [int(fd, "id")]);
  refresh();
}

export async function saveSettings(fd: FormData) {
  await requireAuth();
  const day = Math.min(Math.max(int(fd, "import_day", 5), 1), 28);
  const lead = Math.min(Math.max(int(fd, "lead_days", 14), 0), 120);
  await tx(async (c) => {
    for (const [k, v] of [["import_day", day], ["lead_days", lead]] as const) {
      await c.query("insert into settings (key, value) values ($1,$2) on conflict (key) do update set value = excluded.value", [k, String(v)]);
    }
  });
  refresh();
  redirect("/forecast?saved=1");
}
