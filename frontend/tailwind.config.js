/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Warna Utama Dokumen NewsBit
        paper: "#F4EFE6",
        card: "#FFFDF8",
        ink: "#1F1B16",
        "ink-soft": "#5B5348",
        vermilion: "#C23B1F",
        teal: "#1F6F68",
        mustard: "#F2C14E",

        // Token Tambahan dari Google Stitch (agar class HTML Stitch tetap jalan)
        surface: "#FFF8F3",
        "surface-container": "#F6ECE4",
        "surface-container-low": "#FCF2E9",
        "surface-container-high": "#F0E7DE",
        "surface-container-highest": "#EAE1D8",
        "surface-container-lowest": "#FFFFFF",
        "on-surface": "#1F1B16",
        "on-surface-variant": "#59413C",
        primary: "#A02207",
        "primary-container": "#C23B1F",
        "on-primary": "#FFFFFF",
        "on-primary-container": "#FFE8E3",
        secondary: "#166963",
        "secondary-fixed": "#A6F0E7",
        "on-secondary": "#FFFFFF",
        "tertiary-fixed": "#FFDF9D",
        "tertiary-fixed-dim": "#F0C04D",
        error: "#BA1A1A",
        "error-container": "#FFDAD6",
      },
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        headline: ["Fraunces", "Georgia", "serif"],
        body: ["IBM Plex Sans", "system-ui", "sans-serif"],
        mono: ["IBM Plex Mono", "ui-monospace", "monospace"],
      },
      borderRadius: {
        retro: "4px",
      },
      boxShadow: {
        retro: "4px 4px 0px 0px #1F1B16",
        "retro-sm": "2px 2px 0px 0px #1F1B16",
        "retro-lg": "5px 5px 0px 0px #1F1B16",
      },
    },
  },
  plugins: [],
}