import type { Config } from "tailwindcss";
import { COLORS, RADII } from "./lib/design-tokens";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Brand — Primary (Mango)
        mango: COLORS.mango,
        // Brand — Positive (Lime)
        lime: COLORS.lime,
        // Brand — Accent (Grape)
        grape: COLORS.grape,
        // Brand — Neutrals
        midnight: COLORS.midnight,
        "ps-slate": COLORS["ps-slate"],
        mist: COLORS.mist,
        cloud: COLORS.cloud,
        "ps-white": COLORS["ps-white"],

        // Legacy aliases (existing pages reference these)
        background: "var(--color-background)",
        foreground: "var(--color-foreground)",
        accent: "var(--color-accent)",
        "muted-bg": "var(--color-muted-bg)",
      },
      fontFamily: {
        display: ["var(--font-display)", "sans-serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      borderRadius: {
        btn: RADII.btn,
        card: RADII.card,
        pill: RADII.pill,
      },
    },
  },
  plugins: [],
};

export default config;
