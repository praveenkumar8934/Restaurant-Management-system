import path from "path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot:
    process.env.NEXT_STANDALONE === "1" ? __dirname : path.join(__dirname, ".."),
  output: process.env.NEXT_STANDALONE === "1" ? "standalone" : undefined,
  images: {
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "http", hostname: "localhost" },
    ],
  },
};

export default nextConfig;
