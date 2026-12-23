// Light, dark, or whatever the device uses (the default). The choice belongs
// to this browser; printed documents have their own page and stay black on white.
export type ThemeChoice = "system" | "light" | "dark";
export type Theme = "light" | "dark";

const KEY = "theme";
const BAR_COLOR: Record<Theme, string> = { light: "#1d4ed8", dark: "#0b1220" };

export const themeFrom = (value: unknown): ThemeChoice => (value === "light" || value === "dark" ? value : "system");
export const resolveTheme = (choice: ThemeChoice, systemDark: boolean): Theme =>
  choice === "system" ? (systemDark ? "dark" : "light") : choice;
export const nextThemeChoice = (choice: ThemeChoice): ThemeChoice =>
  choice === "system" ? "light" : choice === "light" ? "dark" : "system";

function storedChoice(): ThemeChoice {
  try { return themeFrom(localStorage.getItem(KEY)); } catch { return "system"; }
}

export interface ThemeState { choice: ThemeChoice; theme: Theme }
let state: ThemeState = { choice: "system", theme: "light" };
const listeners = new Set<() => void>();

function apply(choice: ThemeChoice): void {
  const theme = resolveTheme(choice, window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (choice !== state.choice || theme !== state.theme) state = { choice, theme };
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[theme]);
  listeners.forEach((listener) => listener());
}

/** Follows the device and the other tabs for as long as the app is open. */
export function installTheme(): void {
  apply(storedChoice());
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => apply(state.choice));
  window.addEventListener("storage", (event) => { if (event.key === KEY || event.key === null) apply(storedChoice()); });
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, choice);
  } catch { /* storage blocked: the choice lasts until the page is closed */ }
  apply(choice);
}

export const themeState = (): ThemeState => state;
export function onThemeChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
