// Display preferences shared by server and client code.
export type Theme = "dark" | "light" | "system";
export type UnitSystem = "imperial" | "metric";

export const THEME_COOKIE = "wb-theme";

export function parseTheme(value: string | undefined | null): Theme {
  return value === "light" || value === "system" ? value : "dark";
}

/** Apply a theme to <html> immediately and remember it for server renders. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.remove("dark", "light", "system");
  root.classList.add(theme);
  document.cookie = `${THEME_COOKIE}=${theme}; path=/; max-age=31536000; samesite=lax`;
}
