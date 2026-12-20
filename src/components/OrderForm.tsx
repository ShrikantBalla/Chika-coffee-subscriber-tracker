import type { Order, PlanDef, Product } from "@/lib/data";
import { DEFAULT_CADENCE, SLA_DAYS } from "@/lib/data";
import { today } from "@/lib/dates";
import ConfirmedOn from "./ConfirmedOn";
import PlanFields from "./PlanFields";

export default function OrderForm({
  products,
  plans,
  available,
  order,
  action,
  error,
}: {
  products: Product[];
  plans: PlanDef[];
  available?: Record<number, number>;
  order?: Order;
  action: (fd: FormData) => Promise<void>;
  error?: string;
}) {
  const qty = new Map(order?.items.map((i) => [i.product_id, i.qty]));
  const recurring = order ? order.cadence_days !== null : true;
  // Show products that are active, plus any already on this order (even if archived since).
  const shown = products.filter((p) => p.active || qty.has(p.id));

  return (
    <form action={action}>
      {error && <div className="alert bad">{error}</div>}
      {order && <input type="hidden" name="id" value={order.id} />}

      <label htmlFor="customer_name">Customer / café name</label>
      <input id="customer_name" name="customer_name" defaultValue={order?.customer_name} required />

      <div className="grid2">
        <div>
          <label htmlFor="channel">Channel</label>
          <select id="channel" name="channel" defaultValue={order?.channel ?? "subscriber"}>
            <option value="subscriber">Subscriber (DTC)</option>
            <option value="cafe">Café (B2B)</option>
          </select>
        </div>
        <div>
          <label htmlFor="phone">WhatsApp / phone</label>
          <input id="phone" name="phone" type="tel" placeholder="+31 6 …" defaultValue={order?.phone ?? ""} />
        </div>
      </div>

      <label htmlFor="address">Delivery address</label>
      <input id="address" name="address" defaultValue={order?.address ?? ""} />

      <div className="grid2">
        <div>
          <label htmlFor="kind">Type</label>
          <select id="kind" name="kind" defaultValue={recurring ? "recurring" : "one-off"}>
            <option value="recurring">Recurring</option>
            <option value="one-off">One-off</option>
          </select>
        </div>
        <div>
          <label htmlFor="cadence_days">Repeat every (days)</label>
          <input id="cadence_days" name="cadence_days" type="number" min={1} max={365} defaultValue={order?.cadence_days ?? DEFAULT_CADENCE} />
        </div>
      </div>

      <ConfirmedOn defaultValue={order?.confirmed_on ?? today()} days={SLA_DAYS} showDue={!order} />

      {order && (
        <div className="grid2">
          <div>
            <label htmlFor="next_delivery">Next delivery (change to reschedule)</label>
            <input id="next_delivery" name="next_delivery" type="date" required defaultValue={order.next_delivery} />
          </div>
          <div>
            <label htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={order.status}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        </div>
      )}

      <PlanFields
        plans={plans.map((p) => ({ name: p.name, mode: p.mode, bags: p.bags, items: Object.fromEntries(p.items.map((i) => [i.product_id, i.qty])) }))}
        lots={shown.map((p) => ({ id: p.id, name: p.name }))}
        defaultPlan={order?.plan ?? ""}
        defaultQty={Object.fromEntries(shown.map((p) => [p.id, qty.get(p.id) ?? 0]))}
        available={available}
      />

      <label htmlFor="notes">Notes</label>
      <textarea id="notes" name="notes" defaultValue={order?.notes ?? ""} />

      <div className="actions">
        <button type="submit">{order ? "Save changes" : "Create order"}</button>
      </div>
    </form>
  );
}
