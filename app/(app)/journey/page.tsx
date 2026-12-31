import { desc } from "drizzle-orm";
import { JourneyOverview } from "@/components/journey-overview";
import { PageHeader } from "@/components/page-header";
import { Records } from "@/components/records";
import { getOptions } from "@/db/options";
import { asUser } from "@/db/planner";
import { goals, goalSubtasks, journal, pointEvents, reviews } from "@/db/planner-schema";
import { getToday, PLANNER_YEAR } from "@/lib/config";
import { addMonths } from "@/lib/dates";
import { longestStreak, streak } from "@/lib/game";
import { goalProgress } from "@/lib/goals";

export const metadata = { title: "Journey · 2027 Life Planner" };

export default async function JourneyPage() {
  const today = await getToday();
  const [rows, earned, goalRows, subtasks, reviewed, options] = await asUser((scope) => {
    const { tx, mine } = scope;
    return Promise.all([
      tx.select().from(journal).where(mine(journal)).orderBy(desc(journal.date), desc(journal.id)).limit(300),
      tx.select({ date: pointEvents.date, points: pointEvents.points }).from(pointEvents).where(mine(pointEvents)),
      tx.select({ id: goals.id, progress: goals.progress }).from(goals).where(mine(goals)),
      tx.select({ goalId: goalSubtasks.goalId, isDone: goalSubtasks.isDone }).from(goalSubtasks).where(mine(goalSubtasks)),
      tx.select({ month: reviews.month }).from(reviews).where(mine(reviews)),
      getOptions(scope),
    ]);
  });

  const points = earned.reduce((n, e) => n + e.points, 0);
  const dates = earned.map((e) => e.date);
  const longest = longestStreak(dates);
  const goalsDone = goalRows.filter((g) => goalProgress(subtasks.filter((s) => s.goalId === g.id), g.progress === 100).complete).length;
  const subtasksDone = subtasks.filter((s) => s.isDone).length;

  const start = Date.parse(`${PLANNER_YEAR}-01-01`);
  const length = Date.parse(`${PLANNER_YEAR + 1}-01-01`) - start;
  const elapsed = Math.round(Math.min(Math.max((Date.parse(today) - start) / length, 0), 1) * 100);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(`${PLANNER_YEAR}-01`, i);
    return { month, current: today.startsWith(month), points: earned.reduce((n, e) => (e.date.startsWith(month) ? n + e.points : n), 0) };
  });

  const milestones = [
    { title: "First step", detail: "Earn your first points", reached: points > 0 },
    { title: "One week", detail: "A 7 day streak", reached: longest >= 7 },
    { title: "Habit formed", detail: "A 30 day streak", reached: longest >= 30 },
    { title: "First hundred", detail: "Earn 100 points", reached: points >= 100 },
    { title: "High camp", detail: "Earn 1,000 points", reached: points >= 1000 },
    { title: "Summit", detail: "Complete a goal", reached: goalsDone > 0 },
    { title: "Step by step", detail: "Finish 10 goal sub-tasks", reached: subtasksDone >= 10 },
    { title: "Storyteller", detail: "Write 10 journal entries", reached: rows.length >= 10 },
    { title: "Looking back", detail: "Save a monthly review", reached: reviewed.length > 0 },
  ];

  return (
    <>
      <PageHeader title="Journey" subtitle="How far you've climbed" />
      <JourneyOverview points={points} streakDays={streak(dates, today)} year={PLANNER_YEAR} elapsed={elapsed} months={months} milestones={milestones} />
      <h2 className="section-title">Moments and memories</h2>
      <Records resource="journal" options={options} rows={rows} defaults={{ date: today }} empty="Your story starts with the first entry." />
    </>
  );
}
