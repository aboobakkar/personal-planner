import Link from "next/link";
import { connection } from "next/server";

export default async function NotFound() {
  // See the login page: a prerendered page could not carry the script nonce.
  await connection();
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="card w-full max-w-sm space-y-3 text-center">
        <h1 className="font-serif text-2xl font-semibold">Page not found</h1>
        <Link href="/" className="btn w-full">
          Back to Today
        </Link>
      </div>
    </main>
  );
}
