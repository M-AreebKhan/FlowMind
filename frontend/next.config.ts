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
  // Pages were renamed over time (Tasks/Topics -> Assignments, Workflow/Study Path -> Plan).
  // Old links, including the old Graph Studio and Smart Scheduler pages, keep
  // working by sending visitors to the new pages.
  async redirects() {
    return [
      { source: "/tasks", destination: "/assignments", permanent: false },
      { source: "/topics", destination: "/assignments", permanent: false },
      { source: "/workflow", destination: "/plan", permanent: false },
      { source: "/path", destination: "/plan", permanent: false },
      { source: "/graph", destination: "/plan", permanent: false },
      { source: "/scheduler", destination: "/plan", permanent: false },
    ];
  },
};

export default nextConfig;
