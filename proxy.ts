import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifyToken } from "@/lib/session";

export async function proxy(request: NextRequest) {
  if (await verifyToken(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();
  return NextResponse.redirect(new URL("/login", request.url));
}

export const config = {
  // Everything except the login page and the public files an installer fetches without cookies.
  matcher: ["/((?!login|_next/|manifest.webmanifest|icons/|icon.png|apple-icon.png|sw.js|offline.html).*)"],
};
