import type { Config } from "tailwindcss";
import { COLORS, RADII } from "./lib/design-tokens";

const config: Config = {
  content: ["./entrypoints/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        mango: COLORS.mango,
        lime: COLORS.lime,
        grape: COLORS.grape,
        midnight: COLORS.midnight,
        slate: COLORS["ps-slate"],
        mist: COLORS.mist,
        cloud: COLORS.cloud,
      },
      fontFamily: {
        display: ["'Bricolage Grotesque'", "sans-serif"],
        body: ["'Outfit'", "sans-serif"],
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
