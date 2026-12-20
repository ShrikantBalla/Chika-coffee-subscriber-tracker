import { addProduct, toggleProduct, updateProduct } from "../../actions";
import { FORECAST_DAYS, getMovements, getProducts } from "@/lib/data";

export default async function Inventory() {
  const [products, movements] = await Promise.all([getProducts(), getMovements()]);

  return (
    <>
      <h1>Stock</h1>
      <p className="muted">
        Stock goes down automatically when you tap “Delivered”. Use the +/− box to record restocks or corrections.
        “Committed” = bags promised to deliveries in the next {FORECAST_DAYS} days. “Can source / 4 wks” is how many bags of
        this lot you can import each cycle; it feeds the sustainable-capacity number on Forecast.
      </p>

      {products.map((p) => {
        const short = p.active && p.committed > p.stock;
        const low = p.active && !short && p.stock <= p.reorder_level;
        return (
          <div key={p.id} className="card" style={p.active ? undefined : { opacity: 0.55 }}>
            <div className="row">
              <div>
                <b>{p.name}</b>{" "}
                {short && <span className="badge bad">short</span>}
                {low && <span className="badge warn">low</span>}
                {!p.active && <span className="badge">archived</span>}
                <div className="muted">
                  <b style={{ color: "var(--ink)", fontSize: "1.1rem" }}>{p.stock}</b> in stock · {p.committed} committed
                </div>
              </div>
              <form action={toggleProduct}>
                <input type="hidden" name="id" value={p.id} />
                <button className="ghost sm" type="submit">{p.active ? "Archive" : "Restore"}</button>
              </form>
            </div>
            <form action={updateProduct} className="inline" style={{ marginTop: 10 }}>
              <input type="hidden" name="id" value={p.id} />
              <input name="delta" type="number" placeholder="+/−" aria-label="Change in stock" />
              <input className="wide" name="reason" placeholder="reason (optional)" aria-label="Reason" />
              <span className="muted">reorder at</span>
              <input name="reorder_level" type="number" min={0} defaultValue={p.reorder_level} aria-label="Reorder level" />
              <span className="muted">can source / 4 wks</span>
              <input name="monthly_supply" type="number" min={0} defaultValue={p.monthly_supply ?? ""} placeholder="bags" aria-label="Bags you can source per 4 weeks" />
              <button className="sm" type="submit">Save</button>
            </form>
          </div>
        );
      })}

      <h2>Add a lot</h2>
      <form action={addProduct} className="inline">
        <input className="wide" name="name" placeholder="Name" required style={{ width: 220 }} />
        <input name="stock" type="number" min={0} placeholder="stock" />
        <input name="reorder_level" type="number" min={0} placeholder="reorder at" defaultValue={3} />
        <button className="sm" type="submit">Add</button>
      </form>

      <h2>Recent movements</h2>
      {movements.length === 0 && <p className="muted">None yet.</p>}
      {movements.map((m) => (
        <div key={m.id} className="muted">
          {m.created_at} · {m.name} · <b style={{ color: m.delta < 0 ? "var(--bad)" : "var(--ok)" }}>{m.delta > 0 ? "+" : ""}{m.delta}</b> · {m.reason}
        </div>
      ))}
    </>
  );
}
