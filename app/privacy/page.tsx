import Link from "next/link";
import { connection } from "next/server";

export const metadata = { title: "Privacy · Life Planner" };

const SECTIONS: { title: string; items: string[] }[] = [
  {
    title: "In short",
    items: [
      "This is a small, private planner for invited people. There are no ads, no tracking and no analytics, and nothing is sold or shared.",
      "Other people who use it cannot see your entries, and the admin page does not show them to the owner either.",
      "Your entries are not end-to-end encrypted. The owner runs the database, so they could technically read it. Do not keep passwords or similar secrets here.",
    ],
  },
  {
    title: "What is stored",
    items: [
      "From Google when you first sign in: your name, your email address and Google's id for your account. Your password, contacts, picture and access to your Google account are never stored.",
      "What you enter: tasks, habits, goals, journal, content ideas, money, health, reviews, events, vision board and your settings. Some of this can be sensitive, and all of it is optional.",
      "For every device you sign in on: when, and the kind of browser. Also the last day you opened the planner, and feedback you send.",
      "The owner sees your name, address, the day you joined, the last day you were active, and your feedback.",
    ],
  },
  {
    title: "Cookies",
    items: ["One cookie keeps you signed in and one holds your device's time zone. A short-lived one protects signing in with Google. Your browser also remembers the light or dark theme."],
  },
  {
    title: "Who else is involved",
    items: [
      "Vercel runs the site and Neon holds the database. Like any host, they handle your data and can see technical details such as your IP address.",
      "Google confirms who you are when you sign in.",
      "Vision board pictures are loaded straight from the address you enter, so that site can see your IP address. It is not told which page you were on.",
    ],
  },
  {
    title: "How long it is kept",
    items: [
      "Your entries stay until you delete them or your account.",
      "Deleted to-dos can be restored at first. Once 30 days old, they are removed for good the next time you delete a to-do.",
      "A sign-in ends after 30 days at the latest. To limit repeated sign-in attempts, the IP address they come from is kept for about a day, or until the next attempts after that.",
      "Deleting your account removes everything from the planner at once. Encrypted backups can still hold it for up to 35 days, and the database's own recovery history for a limited time. Only the random id of your account is noted for that time, so that restoring a backup does not bring your account back.",
    ],
  },
  {
    title: "Your choices",
    items: [
      "On the Account page you can download everything stored about you, sign out your other devices, and delete your account.",
      "For questions, or if you can no longer sign in, contact the person who invited you.",
    ],
  },
];

/** Open to everyone, so that people can read it before they sign in. */
export default async function PrivacyPage() {
  // See the login page: a prerendered page could not carry the script nonce.
  await connection();
  return (
    <main className="mx-auto max-w-2xl space-y-3 px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-10 sm:px-6">
      <div className="card">
        <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">Privacy</h1>
        <p className="muted">What Life Planner knows about you, and what happens to it.</p>
      </div>
      {SECTIONS.map(({ title, items }) => (
        <section key={title} className="card" aria-label={title}>
          <h2 className="card-title mb-2">{title}</h2>
          <ul className="list-disc space-y-2 pl-5">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <Link href="/" className="btn">
        Back to the planner
      </Link>
    </main>
  );
}
