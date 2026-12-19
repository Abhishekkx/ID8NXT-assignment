import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // The dataset is read from disk at runtime by the API routes; make sure
  // serverless bundles on Vercel ship with it.
  outputFileTracingIncludes: {
    "/api/**/*": ["./data/**/*"],
    "/": ["./data/**/*"],
  },
};

export default nextConfig;
