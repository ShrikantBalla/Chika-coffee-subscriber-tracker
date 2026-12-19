import OrderForm from "@/components/OrderForm";
import { getProducts } from "@/lib/data";
import { saveOrder } from "../../../actions";

export default async function NewOrder({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const products = await getProducts();
  return (
    <>
      <h1>New order</h1>
      <OrderForm products={products} action={saveOrder} error={error} />
    </>
  );
}
