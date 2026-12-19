import OrderForm from "@/components/OrderForm";
import { getPlans, getProducts } from "@/lib/data";
import { saveOrder } from "../../../actions";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [products, plans] = await Promise.all([getProducts(), getPlans()]);
  return (
    <>
      <h1>New order</h1>
      <OrderForm products={products} plans={plans} action={saveOrder} error={error} />
    </>
  );
}
