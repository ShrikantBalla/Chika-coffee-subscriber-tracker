import { savePlan, togglePlan } from "../../actions";
import { getPlanDefs, getProducts, type PlanDef, type Product } from "@/lib/data";

function PlanForm({ plan, lots }: { plan?: PlanDef; lots: Product[] }) {
  const qty = new Map(plan?.items.map((i) => [i.product_id, i.qty]));
  return (
    <form action={savePlan}>
      {plan && <input type="hidden" name="id" value={plan.id} />}
      <div className="grid2">
        <div>
          <label htmlFor={`n${plan?.id ?? "new"}`}>Name</label>
          <input id={`n${plan?.id ?? "new"}`} name="name" defaultValue={plan?.name} required />
        </div>
        <div>
          <label htmlFor={`m${plan?.id ?? "new"}`}>Contents</label>
          <select id={`m${plan?.id ?? "new"}`} name="mode" defaultValue={plan?.mode ?? "fixed"}>
            <option value="fixed">Fixed bags per lot</option>
            <option value="choice">Customer picks lots</option>
          </select>
        </div>
      </div>
      <div className="grid2">
        <div>
          <label>Early Brew price (€/delivery)</label>
          <input name="price" inputMode="decimal" defaultValue={plan?.price ?? ""} placeholder="8.90" />
        </div>
        <div>
          <label>Standard price (€)</label>
          <input name="standard_price" inputMode="decimal" defaultValue={plan?.standard_price ?? ""} placeholder="10.50" />
        </div>
      </div>
      <label>Fixed plan: bags per delivery, per lot</label>
      <div className="items">
        {lots.map((l) => (
          <div key={l.id} style={{ display: "contents" }}>
            <label>{l.name}</label>
            <input name={`qty_${l.id}`} type="number" min={0} defaultValue={qty.get(l.id) ?? 0} />
          </div>
        ))}
      </div>
      <label>“Customer picks lots” plan: total bags per delivery</label>
      <input name="bags" type="number" min={1} defaultValue={plan?.mode === "choice" ? plan.bags : 2} />
      <div className="actions">
        <button className="sm" type="submit">{plan ? "Save plan" : "Add plan"}</button>
      </div>
    </form>
  );
}

export default async function Plans({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const sp = await searchParams;
  const [plans, products] = await Promise.all([getPlanDefs(true), getProducts()]);
  const lots = products.filter((p) => p.active);

  return (
    <>
      <h1>Plans</h1>
      <p className="muted">
        These mirror the plans on your website. They drive the pack contents on new orders, the “room for new subscribers”
        numbers and the revenue forecast. Prices include BTW; the Early Brew price applies to a subscriber’s first 3 deliveries.
      </p>
      {sp.error && <div className="alert bad">{sp.error}</div>}
      {sp.saved && <div className="alert ok">Saved.</div>}

      {plans.map((p) => (
        <details key={p.id} className="card" style={p.active ? undefined : { opacity: 0.6 }}>
          <summary>
            <b>{p.name}</b>{" "}
            <span className="muted">
              {p.mode === "fixed" ? p.items.map((i) => `${i.qty}× ${i.name}`).join(", ") : `${p.bags} bags, customer’s choice`}
              {p.price != null ? ` · €${p.price.toFixed(2)}` : ""}{!p.active ? " · archived" : ""}
            </span>
          </summary>
          <PlanForm plan={p} lots={lots} />
          <form action={togglePlan} style={{ marginTop: 8 }}>
            <input type="hidden" name="id" value={p.id} />
            <button className="ghost sm" type="submit">{p.active ? "Archive plan" : "Restore plan"}</button>
          </form>
        </details>
      ))}

      <h2>Add a plan</h2>
      <details className="card">
        <summary><b>New plan</b></summary>
        <PlanForm lots={lots} />
      </details>
    </>
  );
}
