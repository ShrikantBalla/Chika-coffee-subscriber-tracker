import Link from "next/link";
import { getOrders, itemsSummary } from "@/lib/data";
import { formatDate } from "@/lib/dates";

const TABS = ["active", "paused", "completed", "cancelled", "all"] as const;

export default async function Orders({ searchParams }: { searchParams: Promise<{ status?: string; saved?: string }> }) {
  const sp = await searchParams;
  const status = TABS.includes(sp.status as (typeof TABS)[number]) ? sp.status! : "active";
  const orders = await getOrders(status);

  return (
    <>
      <div className="row">
        <h1>Orders</h1>
        <Link className="btn sm" href="/orders/new">+ New order</Link>
      </div>
      {sp.saved && <div className="alert ok">Saved.</div>}
      <div className="tabs">
        {TABS.map((t) => (
          <Link key={t} href={`/orders?status=${t}`} className={t === status ? "on" : ""}>{t}</Link>
        ))}
      </div>
      {orders.length === 0 && <p className="muted">No {status === "all" ? "" : status} orders.</p>}
      {orders.map((o) => (
        <Link key={o.id} href={`/orders/${o.id}`} style={{ textDecoration: "none", color: "inherit" }}>
          <div className="card">
            <div className="row">
              <div>
                <b>{o.customer_name}</b>{" "}
                <span className="badge">{o.channel === "cafe" ? "café" : "subscriber"}</span>{" "}
                {o.plan && <span className="badge ok">{o.plan}</span>}{" "}
                {o.status !== "active" && <span className="badge warn">{o.status}</span>}
                <div className="muted">{itemsSummary(o)}</div>
                <div className="muted">
                  {o.cadence_days ? `Every ${o.cadence_days} days` : "One-off"} · {o.deliveries_done} delivered
                </div>
              </div>
              <div className="muted">{formatDate(o.next_delivery)}</div>
            </div>
          </div>
        </Link>
      ))}
    </>
  );
}
