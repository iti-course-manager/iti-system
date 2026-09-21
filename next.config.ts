import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverActions: {
    allowedOrigins: ['*.devtunnels.ms', '*.loca.lt'],
  },
};

export default nextConfig;
