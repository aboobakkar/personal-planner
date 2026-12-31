import { exportData } from "@/db/export";

/** Downloads the signed-in person's own data. It takes nothing from the request: the person comes from the session. */
export async function GET() {
  const data = await exportData();
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="life-planner-${data.exportedAt.slice(0, 10)}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
