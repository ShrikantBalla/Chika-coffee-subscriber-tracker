import { redirect } from "next/navigation";
import { createSession, passwordMatches } from "@/lib/auth";

async function login(fd: FormData) {
  "use server";
  let ok = false;
  try {
    ok = passwordMatches(String(fd.get("password") ?? ""));
  } catch {
    redirect("/login?error=config");
  }
  if (!ok) {
    await new Promise((r) => setTimeout(r, 1000)); // slow down guessing
    redirect("/login?error=1");
  }
  await createSession();
  redirect("/");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="login">
      <h1>Chika Ops</h1>
      {error === "config" && <div className="alert bad">Server isn’t configured: set APP_PASSWORD and SESSION_SECRET.</div>}
      {error === "1" && <div className="alert bad">Wrong password.</div>}
      <form action={login}>
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" autoFocus required />
        <div className="actions">
          <button type="submit">Sign in</button>
        </div>
      </form>
    </div>
  );
}
