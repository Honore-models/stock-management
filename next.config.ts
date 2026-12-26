import type { NextConfig } from "next";

// Every page in this app is per-user, authenticated data, so pages render
// dynamically on each request (Cache Components are intentionally off).
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
