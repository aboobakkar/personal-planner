import Link from "next/link";
import { DeleteAccount, EndOtherSessions, FeedbackForm } from "@/components/account";
import { PageHeader } from "@/components/page-header";
import { getDevices } from "@/db/people";
import { requireUser } from "@/lib/auth";
import { deviceTimeZone } from "@/lib/config";
import { formatDate, todayIn } from "@/lib/dates";
import { describeDevice } from "@/lib/device";

export const metadata = { title: "Account · Life Planner" };

export default async function AccountPage() {
  const user = await requireUser();
  const [devices, zone] = await Promise.all([getDevices(), deviceTimeZone()]);
  return (
    <>
      <PageHeader title="Account" subtitle="Your devices, your data and your feedback" />
      <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
        <section className="card space-y-3" aria-label="Signed in">
          <div>
            <h2 className="card-title">Signed in</h2>
            <p className="muted wrap-anywhere">{user.email}</p>
          </div>
          <ul className="space-y-2">
            {devices.map((device, i) => (
              <li key={i} className="flex flex-wrap items-center gap-x-2">
                <span>{describeDevice(device.userAgent)}</span>
                <span className="muted">since {formatDate(todayIn(zone, device.since))}</span>
                {device.current && <span className="chip">This device</span>}
              </li>
            ))}
          </ul>
          {devices.length > 1 && <EndOtherSessions />}
        </section>

        <FeedbackForm />

        <section className="card space-y-3" aria-label="Your data">
          <div>
            <h2 className="card-title">Your data</h2>
            <p className="muted">Everything stored about you, in one JSON file. Keep it somewhere safe: it is not encrypted.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {/* A plain link: this is a file, not a page. */}
            <a href="/export" download className="btn">
              Download my data
            </a>
            <Link href="/privacy" className="btn btn-soft">
              Privacy
            </Link>
          </div>
        </section>

        <DeleteAccount email={user.email} owner={user.role === "owner"} recentlySignedIn={user.recentlySignedIn} />
      </div>
    </>
  );
}
