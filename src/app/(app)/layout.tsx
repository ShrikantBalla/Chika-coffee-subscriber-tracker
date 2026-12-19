import Link from "next/link";
import { logout } from "../actions";

export const dynamic = "force-dynamic";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <header className="top">
        <div className="in">
          <strong>Chika Ops</strong>
          <nav>
            <Link href="/">Today</Link>
            <Link href="/orders">Orders</Link>
            <Link href="/inventory">Stock</Link>
          </nav>
          <form action={logout}>
            <button type="submit">Sign out</button>
          </form>
        </div>
      </header>
      <main>{children}</main>
    </>
  );
}
