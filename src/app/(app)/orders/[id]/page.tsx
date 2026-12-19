import { notFound } from "next/navigation";
import OrderForm from "@/components/OrderForm";
import { getOrder, getProducts } from "@/lib/data";
import { deleteOrder, saveOrder } from "../../../actions";

export default async function EditOrder({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const [{ id }, { error }] = await Promise.all([params, searchParams]);
  const num = Number(id);
  if (!Number.isInteger(num)) notFound();
  const [order, products] = await Promise.all([getOrder(num), getProducts()]);
  if (!order) notFound();

  return (
    <>
      <h1>{order.customer_name}</h1>
      <p className="muted">{order.deliveries_done} deliveries completed</p>
      <OrderForm products={products} order={order} action={saveOrder} error={error} />
      <h2>Danger zone</h2>
      <form action={deleteOrder}>
        <input type="hidden" name="id" value={order.id} />
        <button className="danger sm" type="submit">Delete order</button>
        <span className="muted"> · prefer “Cancelled” status to keep history</span>
      </form>
    </>
  );
}
