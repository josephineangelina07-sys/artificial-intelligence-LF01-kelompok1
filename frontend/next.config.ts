import type { NextConfig } from "next";

// Where the Express backend runs. The browser always calls `/api/v1/...` on
// this app's own origin, and Next.js proxies it here, so no CORS setup is needed
// locally or on Vercel. Read at build/start time on the server, never shipped
// to the browser.
const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3006").replace(
  /\/+$/,
  "",
);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${backendUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
