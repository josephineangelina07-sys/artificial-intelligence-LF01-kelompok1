import type { MetadataRoute } from "next";

// Site identity shared by the root layout's metadata and the web app manifest.
export const SITE_TITLE = "NewsBit — Berita Hari Ini";
export const SITE_DESCRIPTION =
  "Rangkuman berita Indonesia dari berbagai sumber, bisa dipahami dalam 15 detik.";

// The --paper design token. Used for the installed app's title bar and
// splash screen so launching blends into the page background.
export const APP_THEME_COLOR = "#f5f0e6";

/**
 * The web app manifest that makes NewsBit installable (Chrome/Edge show their
 * install button once this is served). Served by app/manifest.ts as
 * /manifest.webmanifest.
 */
export const appManifest: MetadataRoute.Manifest = {
  name: SITE_TITLE,
  short_name: "NewsBit",
  description: SITE_DESCRIPTION,
  lang: "id",
  start_url: "/",
  scope: "/",
  display: "standalone",
  theme_color: APP_THEME_COLOR,
  background_color: APP_THEME_COLOR,
  icons: [
    {
      src: "/icons/icon-192.png",
      sizes: "192x192",
      type: "image/png",
      purpose: "any",
    },
    {
      src: "/icons/icon-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "any",
    },
    {
      src: "/icons/icon-maskable-512.png",
      sizes: "512x512",
      type: "image/png",
      purpose: "maskable",
    },
  ],
};
