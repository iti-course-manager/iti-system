import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: ['*.devtunnels.ms', '*.loca.lt'],
    },
  },
};

export default nextConfig;
