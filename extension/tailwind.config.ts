import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./entrypoints/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        mango: {
          light: "#FFF3E5",
          pale: "#FFD19A",
          DEFAULT: "#FF8A29",
          deep: "#CC6400",
        },
        lime: {
          light: "#E5FBF0",
          pale: "#90EDBE",
          DEFAULT: "#3DD68C",
          deep: "#1A8F55",
        },
        grape: {
          light: "#F0EAFE",
          pale: "#C4B5FD",
          DEFAULT: "#8B5CF6",
          deep: "#5B21B6",
        },
        midnight: "#1A1625",
        slate: "#64607A",
        mist: "#9C98B0",
        cloud: "#F4F3F8",
      },
      fontFamily: {
        display: ["'Bricolage Grotesque'", "sans-serif"],
        body: ["'Outfit'", "sans-serif"],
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
