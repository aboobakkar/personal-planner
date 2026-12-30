/** Field definitions shared by the forms (client) and validation (server). */
export type FieldType = "text" | "textarea" | "date" | "month" | "time" | "int" | "decimal" | "money" | "select" | "url";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  options?: string[];
  min?: number;
  max?: number;
  placeholder?: string;
  /** Spans the whole form row. */
  wide?: boolean;
};

const notes: Field = { name: "notes", label: "Notes", type: "textarea" };

export const RESOURCES = {
  journal: {
    noun: "entry",
    fields: [
      { name: "title", label: "Title", type: "text", required: true, placeholder: "A moment worth keeping", wide: true },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "mood", label: "Mood", type: "select", options: ["😊 Good", "🤩 Great", "😌 Calm", "😐 Okay", "😔 Low"] },
      { name: "body", label: "What happened?", type: "textarea" },
    ],
  },
  goals: {
    noun: "goal",
    fields: [
      { name: "title", label: "Goal", type: "text", required: true, wide: true },
      { name: "area", label: "Area", type: "select", options: ["Career", "Health", "Money", "Learning", "Relationships", "Personal"] },
      { name: "targetDate", label: "Target date", type: "date" },
      { name: "progress", label: "Progress (%)", type: "int", min: 0, max: 100, placeholder: "0" },
      notes,
    ],
  },
  content: {
    noun: "idea",
    fields: [
      { name: "title", label: "Title", type: "text", required: true, wide: true },
      { name: "platform", label: "Platform", type: "select", options: ["YouTube", "Instagram", "Blog", "LinkedIn", "Podcast", "Other"] },
      { name: "status", label: "Status", type: "select", required: true, options: ["Idea", "Drafting", "Scheduled", "Published"] },
      { name: "publishDate", label: "Publish date", type: "date" },
      notes,
    ],
  },
  transactions: {
    noun: "transaction",
    fields: [
      { name: "kind", label: "Type", type: "select", required: true, options: ["Expense", "Income", "Saving"] },
      { name: "amount", label: "Amount", type: "money", required: true, placeholder: "0.00" },
      { name: "category", label: "Category", type: "text", required: true, placeholder: "Food, Salary, SIP…" },
      { name: "date", label: "Date", type: "date", required: true },
      notes,
    ],
  },
  healthLogs: {
    noun: "log",
    fields: [
      { name: "date", label: "Date", type: "date", required: true },
      { name: "weight", label: "Weight (kg)", type: "decimal", min: 0, max: 500 },
      { name: "sleep", label: "Sleep (hours)", type: "decimal", min: 0, max: 24 },
      { name: "water", label: "Water (glasses)", type: "int", min: 0, max: 50 },
      { name: "steps", label: "Steps", type: "int", min: 0, max: 200000 },
      notes,
    ],
  },
  reviews: {
    noun: "review",
    fields: [
      { name: "month", label: "Month", type: "month", required: true },
      { name: "rating", label: "Rating (1–10)", type: "int", min: 1, max: 10 },
      { name: "wins", label: "What went well?", type: "textarea" },
      { name: "challenges", label: "What was hard?", type: "textarea" },
      { name: "lessons", label: "What did I learn?", type: "textarea" },
      { name: "letGo", label: "What am I letting go of?", type: "textarea" },
      { name: "nextFocus", label: "My focus for next month", type: "textarea" },
    ],
  },
  events: {
    noun: "event",
    fields: [
      { name: "title", label: "Event", type: "text", required: true, wide: true },
      { name: "date", label: "Date", type: "date", required: true },
      { name: "time", label: "Time", type: "time" },
      notes,
    ],
  },
  monthPlans: {
    noun: "month plan",
    fields: [
      { name: "month", label: "Month", type: "month", required: true },
      { name: "theme", label: "Theme", type: "text", required: true, placeholder: "Fresh start" },
      { name: "intention", label: "Intention", type: "textarea" },
    ],
  },
  visionItems: {
    noun: "vision",
    fields: [
      { name: "title", label: "Dream", type: "text", required: true, wide: true },
      { name: "category", label: "Category", type: "select", options: ["Travel", "Home", "Career", "Health", "Family", "Learning", "Money"] },
      { name: "imageUrl", label: "Image link (optional)", type: "url", placeholder: "https://…" },
      { name: "caption", label: "Why it matters", type: "textarea" },
    ],
  },
} satisfies Record<string, { noun: string; fields: Field[] }>;

export type ResourceName = keyof typeof RESOURCES;
export type Row = { id: number } & Record<string, string | number | boolean | null | Date>;
