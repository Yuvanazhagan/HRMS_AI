import type { NextConfig } from "next";

// Backend (Azure Functions host). The browser calls same-origin /api/* and Next
// proxies to the backend, so there is no CORS setup and no backend URL hardcoded
// in pages. Override with BACKEND_URL when the backend runs elsewhere.
const BACKEND_URL = (process.env.BACKEND_URL ?? "http://localhost:7071").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  /* config options here */
  devIndicators: false,
  experimental: {
    agentFeedback: true,
  },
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
        destination: `${BACKEND_URL}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
