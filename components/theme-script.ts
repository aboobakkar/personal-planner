// Plain module (no "use client") so the root layout can inline the script as a string.
export const THEMES = ["auto", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export function readTheme(): Theme {
  const saved = localStorage.getItem("theme");
  return saved === "light" || saved === "dark" ? saved : "auto";
}

export function applyTheme(theme: Theme) {
  const dark = theme === "dark" || (theme === "auto" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export const THEME_SCRIPT = `try{var t=localStorage.getItem("theme");if(t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`;

const isDark = { auto: `matchMedia("(prefers-color-scheme: dark)").matches`, light: "false", dark: "true" };
const accountScript = (theme: Theme) =>
  `try{localStorage.setItem("theme","${theme}")}catch(e){}document.documentElement.classList.toggle("dark",${isDark[theme]})`;
/** One fixed text per theme, so that the security policy can allow exactly these. */
export const ACCOUNT_THEME_SCRIPTS: Record<Theme, string> = { auto: accountScript("auto"), light: accountScript("light"), dark: accountScript("dark") };
