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
  // FlowMind became a study planner: Tasks -> Topics, Workflow -> Study Path.
  // Old links (including the old Graph Studio and Smart Scheduler pages)
  // keep working by sending visitors to the new pages.
  async redirects() {
    return [
      { source: "/tasks", destination: "/topics", permanent: false },
      { source: "/workflow", destination: "/path", permanent: false },
      { source: "/graph", destination: "/path", permanent: false },
      { source: "/scheduler", destination: "/path", permanent: false },
    ];
  },
};

export default nextConfig;
