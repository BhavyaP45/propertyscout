import type { Config } from "tailwindcss";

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
        mango: {
          light: "#FFF3E5",
          pale: "#FFD19A",
          DEFAULT: "#FF8A29",
          deep: "#CC6400",
        },
        // Brand — Positive (Lime)
        lime: {
          light: "#E5FBF0",
          pale: "#90EDBE",
          DEFAULT: "#3DD68C",
          deep: "#1A8F55",
        },
        // Brand — Accent (Grape)
        grape: {
          light: "#F0EAFE",
          pale: "#C4B5FD",
          DEFAULT: "#8B5CF6",
          deep: "#5B21B6",
        },
        // Brand — Neutrals
        midnight: "#1A1625",
        "ps-slate": "#64607A",
        mist: "#9C98B0",
        cloud: "#F4F3F8",
        "ps-white": "#FEFEFE",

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
        btn: "12px",
        card: "16px",
        pill: "20px",
      },
    },
  },
  plugins: [],
};

export default config;
