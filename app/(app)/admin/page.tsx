import { FeedbackItem, InviteForm, InviteItem, PersonItem } from "@/components/admin";
import { PageHeader } from "@/components/page-header";
import { getOverview } from "@/db/people";
import { deviceTimeZone } from "@/lib/config";
import { formatDate, todayIn } from "@/lib/dates";

export const metadata = { title: "Admin · Life Planner" };

/** For the owner; everyone else is told it does not exist. It shows accounts, never what is in them. */
export default async function AdminPage() {
  const { people, invites, messages } = await getOverview();
  const zone = await deviceTimeZone();
  const day = (time: Date) => formatDate(todayIn(zone, time));
  return (
    <>
      <PageHeader title="Admin" subtitle="People, invites and feedback" />
      <div className="space-y-3">
        <section className="card space-y-3" aria-label="Invites">
          <div>
            <h2 className="card-title">Invites</h2>
            <p className="muted">Only invited Google accounts can join. No email is sent: tell the person yourself and give them the address of this site.</p>
          </div>
          <InviteForm />
          <ul className="divide-y divide-moss/15 dark:divide-white/15">
            {invites.map(({ id, email, expiresAt, expired }) => (
              <InviteItem key={id} id={id} email={email} status={`${expired ? "Expired" : "Open until"} ${day(expiresAt)}`} />
            ))}
          </ul>
        </section>

        <section className="card space-y-3" aria-label="People">
          <div>
            <h2 className="card-title">People ({people.length})</h2>
            <p className="muted">You cannot see here what anyone has planned.</p>
          </div>
          <ul className="divide-y divide-moss/15 dark:divide-white/15">
            {people.map(({ id, name, email, role, joined, lastActiveOn, disabledAt }) => (
              <PersonItem
                key={id}
                person={{ id, name, email, owner: role === "owner", disabled: disabledAt !== null }}
                details={`Joined ${day(joined)} · ${lastActiveOn ? `last active ${formatDate(lastActiveOn)}` : "not active yet"}`}
              />
            ))}
          </ul>
        </section>

        <section className="card space-y-3" aria-label="Feedback">
          <h2 className="card-title">Feedback</h2>
          {messages.length === 0 && <p className="muted">Nothing yet.</p>}
          <ul className="divide-y divide-moss/15 dark:divide-white/15">
            {messages.map(({ id, message, handled, name, email, createdAt }) => (
              <FeedbackItem key={id} id={id} message={message} handled={handled} from={`${name} · ${email} · ${day(createdAt)}`} />
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
