import { desc, gte, lt } from "drizzle-orm";
import { MonthSwitcher } from "@/components/month-switcher";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { asUser } from "@/db/planner";
import { transactions } from "@/db/planner-schema";
import { addMonths, isMonth } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export const metadata = { title: "Money · Life Planner" };

export default async function MoneyPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  const params = await searchParams;
  const { today, currency, month, rows } = await asUser(async ({ tx, mine, profile: { today, currency } }) => {
    const month = isMonth(params.month) ? params.month : today.slice(0, 7);
    const rows = await tx
      .select()
      .from(transactions)
      .where(mine(transactions, gte(transactions.date, `${month}-01`), lt(transactions.date, `${addMonths(month, 1)}-01`)))
      .orderBy(desc(transactions.date), desc(transactions.id));
    return { today, currency, month, rows };
  });

  const sum = (kind: string) => rows.filter((r) => r.kind === kind).reduce((total, r) => total + r.amount, 0);
  const totals = [
    ["Income", sum("Income")],
    ["Expenses", sum("Expense")],
    ["Saved", sum("Saving")],
    ["Balance", sum("Income") - sum("Expense") - sum("Saving")],
  ] as const;

  return (
    <>
      <PageHeader title="Money" subtitle="Income, spending and savings" />
      <MonthSwitcher month={month} path="/money" />
      <dl className="mb-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {totals.map(([label, value]) => (
          <div key={label} className="card">
            <dt className="muted">{label}</dt>
            <dd className="text-lg font-bold wrap-anywhere">{formatMoney(value, currency, { maximumFractionDigits: 0 })}</dd>
          </div>
        ))}
      </dl>
      <Records
        key={month}
        resource="transactions"
        rows={rows}
        currency={currency}
        defaults={{ date: today.startsWith(month) ? today : `${month}-01` }}
        empty="No transactions this month."
      />
    </>
  );
}
