import type { NextConfig } from "next";

// OILTRACK is an authenticated, fully dynamic app: every page reads live
// inventory data per user, so Cache Components is turned off.
const nextConfig: NextConfig = {
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: ["exceljs", "@react-pdf/renderer"],
};

export default nextConfig;
