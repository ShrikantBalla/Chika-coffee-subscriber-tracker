import { NextResponse, type NextRequest } from "next/server";
import { COOKIE, isValidToken } from "@/lib/auth";

// Everything except the login page and the cron endpoint (which checks CRON_SECRET itself) needs a valid session.
export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Open routes protect themselves: cron checks CRON_SECRET, the calendar feed checks CALENDAR_TOKEN.
  if (pathname === "/login" || pathname.startsWith("/api/cron/") || pathname === "/api/calendar") return NextResponse.next();

  if (await isValidToken(req.cookies.get(COOKIE)?.value)) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
