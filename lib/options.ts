/** The dropdown lists that can be edited in Settings. Their choices live in the planner_options table. */
export const OPTION_GROUPS = {
  goal_area: { title: "Goal areas", hint: "Area of a goal", required: false },
  content_platform: { title: "Content platforms", hint: "Where an idea will be published", required: false },
  content_status: { title: "Content statuses", hint: "The stages an idea moves through", required: true },
  vision_category: { title: "Vision categories", hint: "Category of a vision board dream", required: false },
  journal_mood: { title: "Journal moods", hint: "How an entry felt", required: false },
} as const;

export type OptionGroup = keyof typeof OPTION_GROUPS;
/** Active labels per group, in display order. */
export type Options = Partial<Record<OptionGroup, string[]>>;

export const isOptionGroup = (value: unknown): value is OptionGroup => typeof value === "string" && Object.hasOwn(OPTION_GROUPS, value);
