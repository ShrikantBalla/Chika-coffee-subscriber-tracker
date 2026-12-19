import type { Order, Product } from "@/lib/data";
import { DEFAULT_CADENCE } from "@/lib/data";
import { addDays, today } from "@/lib/dates";

export default function OrderForm({
  products,
  order,
  action,
  error,
}: {
  products: Product[];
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

      <div className="grid2">
        <div>
          <label htmlFor="next_delivery">Next delivery</label>
          <input id="next_delivery" name="next_delivery" type="date" required defaultValue={order?.next_delivery ?? addDays(today(), 7)} />
        </div>
        {order && (
          <div>
            <label htmlFor="status">Status</label>
            <select id="status" name="status" defaultValue={order.status}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>
        )}
      </div>

      <label>Bags per delivery</label>
      <div className="items">
        {shown.map((p) => (
          <div key={p.id} style={{ display: "contents" }}>
            <label htmlFor={`qty_${p.id}`}>{p.name}</label>
            <input id={`qty_${p.id}`} name={`qty_${p.id}`} type="number" min={0} defaultValue={qty.get(p.id) ?? 0} />
          </div>
        ))}
      </div>

      <label htmlFor="notes">Notes</label>
      <textarea id="notes" name="notes" defaultValue={order?.notes ?? ""} />

      <div className="actions">
        <button type="submit">{order ? "Save changes" : "Create order"}</button>
      </div>
    </form>
  );
}
