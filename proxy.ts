import { NextResponse, type NextRequest } from "next/server";
import { THEME_SCRIPT } from "@/components/theme-script";

const base64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const themeHash = crypto.subtle.digest("SHA-256", new TextEncoder().encode(THEME_SCRIPT)).then(base64);

/** Next.js reads the nonce from this header on the request and adds it to its own scripts. */
async function contentSecurityPolicy() {
  const nonce = base64(crypto.getRandomValues(new Uint8Array(16)));
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'sha256-${await themeHash}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // React and Radix set style attributes, which a nonce cannot cover.
    "style-src 'self' 'unsafe-inline'",
    // Vision board pictures come from any address.
    "img-src 'self' data: https: http:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Only sends visitors without a session cookie to the login page early. Whether a session is real is decided by requireUser(). */
const SESSION_COOKIES = ["better-auth.session_token", "__Secure-better-auth.session_token"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const open = pathname === "/login" || pathname.startsWith("/api/auth/");
  if (!open && !SESSION_COOKIES.some((name) => request.cookies.has(name))) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  const policy = await contentSecurityPolicy();
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = {
  // Everything except the public files an installer fetches without cookies.
  matcher: ["/((?!_next/|manifest.webmanifest|icons/|icon.png|apple-icon.png|sw.js|offline.html).*)"],
};
