import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: [
        '*.devtunnels.ms', 
        '*.loca.lt', 
        '0pdwbqq0-3000.uks1.devtunnels.ms', 
        '*.uks1.devtunnels.ms'
      ],
    },
  },
};

export default nextConfig;
