import type { Config } from "tailwindcss";
import colors from "tailwindcss/colors";

// ── Design tokens ─────────────────────────────────────────────────────────────
// Neutrals ("gray") and "white" resolve to CSS variables defined in globals.css,
// so every existing gray-* / text-white class flips automatically between the
// dark (default) and light themes. Use `on-color` for text that sits on a
// saturated fill (buttons, badges) and must stay white in both themes.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const gray = Object.fromEntries(
  [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((s) => [s, v(`gray-${s}`)])
);

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ["class", ".dark"],
  theme: {
    extend: {
      colors: {
        gray,
        white: v("white"),
        "on-color": "#ffffff",
        // Brand accent. The legacy `orange-*` classes across the strength screens
        // now render in the strength discipline colour (violet).
        orange: colors.violet,
        accent: { DEFAULT: colors.violet[500], dark: colors.violet[600] },
        // Discipline colours — use via lib/disciplines.ts, not ad hoc.
        bike: colors.blue,
        swim: colors.teal,
        run: colors.emerald,
        strength: colors.violet,
        recovery: colors.amber,
      },
      fontVariantNumeric: { tabular: "tabular-nums" },
    },
  },
  plugins: [],
};

export default config;
