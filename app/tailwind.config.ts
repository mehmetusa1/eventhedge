import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          950: "#06080b",
          900: "#0a0d12",
          850: "#0e1218",
          800: "#121821",
          700: "#1a222d",
          600: "#252f3c",
          500: "#3a4656",
          400: "#5d6b7e",
          300: "#8795a8",
          200: "#b4bfcd",
          100: "#dde3ea",
        },
        gain: { DEFAULT: "#2ee59d", dim: "#1b8f62" },
        loss: { DEFAULT: "#ff5d6c", dim: "#a33a45" },
        hedge: { DEFAULT: "#f6b545", dim: "#a8781f" },
        cyan: { DEFAULT: "#5ad1ff" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      boxShadow: {
        panel: "0 0 0 1px rgba(255,255,255,0.04), 0 12px 40px -18px rgba(0,0,0,0.8)",
      },
    },
  },
  plugins: [],
} satisfies Config;
