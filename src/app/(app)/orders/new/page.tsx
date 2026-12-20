import OrderForm from "@/components/OrderForm";
import { getPlanDefs, getProducts } from "@/lib/data";
import { buildForecast } from "@/lib/forecast";
import { saveOrder } from "../../../actions";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [products, plans, fc] = await Promise.all([getProducts(), getPlanDefs(), buildForecast()]);
  const available = Object.fromEntries(fc.lots.map((l) => [l.id, l.available]));
  return (
    <>
      <h1>New order</h1>
      <OrderForm products={products} plans={plans} available={available} action={saveOrder} error={error} />
    </>
  );
}
