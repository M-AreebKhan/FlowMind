import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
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
  // "Graph Studio" and "Smart Scheduler" were merged into one Workflow page.
  // Old links keep working by sending visitors there.
  async redirects() {
    return [
      { source: "/graph", destination: "/workflow", permanent: false },
      { source: "/scheduler", destination: "/workflow", permanent: false },
    ];
  },
};

export default nextConfig;
