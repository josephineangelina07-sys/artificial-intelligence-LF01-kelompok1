import type { NextConfig } from "next";

// Where the Express backend runs. The browser always calls `/api/v1/...` on
// this app's own origin, and Next.js proxies it here, so no CORS setup is
// needed. Never shipped to the browser. Rewrites are fixed at build time, so in
// production (ADR-0011) the Docker image is built with BACKEND_URL pointing at
// the backend's Compose service.
const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3006").replace(
  /\/+$/,
  "",
);

const nextConfig: NextConfig = {
  // Self-contained server for the production Docker image (ADR-0011).
  output: "standalone",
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
