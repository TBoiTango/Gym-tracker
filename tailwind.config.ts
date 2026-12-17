import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

// ── Design tokens ─────────────────────────────────────────────────────────────
// Every colour resolves to a CSS variable, so dark (default) and light themes
// swap in one place. The look is deliberately quiet, like Whoop and Oura:
// near-black cool neutrals, off-white primary actions, and soft, muted sport
// colours used for data rather than decoration.
//
//   gray-*      neutrals (950 = page, 900 = card, 800 = border)
//   accent-*    primary actions; also answers to the legacy `orange-*` classes
//   swim / bike / run / strength / recovery / hybrid / flow / outdoor / sports
//               discipline colours (lib/disciplines.ts)
//   green / red / yellow / blue …   status colours, toned to match
//   on-color    text that sits on any filled accent/discipline/status colour
const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Ladder = Record<(typeof SHADES)[number], number>;

// Lightness per shade. In dark mode fills are light pastels with dark text; in
// light mode the mid shades drop so fills take white text and text stays legible.
const DARK: Ladder = { 50: 96, 100: 92, 200: 86, 300: 80, 400: 74, 500: 67, 600: 59, 700: 47, 800: 28, 900: 17, 950: 11 };
const LIGHT: Ladder = { 50: 97, 100: 94, 200: 88, 300: 44, 400: 40, 500: 45, 600: 39, 700: 33, 800: 90, 900: 94, 950: 97 };
const ACCENT_DARK: Ladder = { 50: 98, 100: 97, 200: 95, 300: 96, 400: 92, 500: 92, 600: 83, 700: 70, 800: 32, 900: 19, 950: 12 };
const ACCENT_LIGHT: Ladder = { 50: 97, 100: 95, 200: 90, 300: 24, 400: 20, 500: 14, 600: 24, 700: 32, 800: 86, 900: 93, 950: 96 };

// hue, saturation (%)
const HUES = {
  accent: [222, 10],
  swim: [188, 46],
  bike: [221, 62],
  run: [152, 38],
  strength: [252, 24],
  recovery: [36, 60],
  hybrid: [18, 62],    // HYROX, CrossFit & HIIT
  flow: [292, 24],     // yoga & mobility, Pilates
  outdoor: [84, 30],   // walking, hiking, climbing
  sports: [336, 36],   // team sports
  danger: [4, 60],
  warning: [42, 66],
} as const;
type Hue = keyof typeof HUES;

function hslToRgb(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0), f(8), f(4)].map((x) => Math.round(x * 255)).join(" ");
}
function vars(name: Hue, ladder: Ladder) {
  const [h, s] = HUES[name];
  return Object.fromEntries(SHADES.map((n) => [`--${name}-${n}`, hslToRgb(h, s, ladder[n])]));
}
const themeVars = (light: boolean) =>
  Object.assign(
    {},
    ...(Object.keys(HUES) as Hue[]).map((n) =>
      vars(n, n === "accent" ? (light ? ACCENT_LIGHT : ACCENT_DARK) : light ? LIGHT : DARK)
    ),
    { "--on-color": light ? "255 255 255" : "12 14 18" }
  );

const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;
const scale = (name: string) => Object.fromEntries(SHADES.map((s) => [s, v(`${name}-${s}`)]));

const accent = scale("accent");
const palette = {
  gray: scale("gray"),
  white: v("white"),
  "on-color": v("on-color"),
  accent: { ...accent, DEFAULT: accent[500], dark: accent[600] },
  orange: accent,             // legacy primary-action classes
  swim: scale("swim"), teal: scale("swim"), cyan: scale("swim"),
  bike: scale("bike"), blue: scale("bike"), sky: scale("bike"), indigo: scale("bike"),
  run: scale("run"), green: scale("run"), emerald: scale("run"), lime: scale("run"),
  strength: scale("strength"), violet: scale("strength"), purple: scale("strength"), fuchsia: scale("strength"),
  recovery: scale("recovery"), amber: scale("recovery"),
  hybrid: scale("hybrid"), flow: scale("flow"), outdoor: scale("outdoor"), sports: scale("sports"),
  yellow: scale("warning"),
  red: scale("danger"), rose: scale("danger"), pink: scale("danger"),
};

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
      colors: palette,
      fontVariantNumeric: { tabular: "tabular-nums" },
    },
  },
  plugins: [
    plugin(({ addBase }) => {
      addBase({
        ":root, .dark": themeVars(false),
        ".light": themeVars(true),
        "@media (prefers-color-scheme: light)": { ".system": themeVars(true) },
      });
    }),
  ],
};

export default config;
