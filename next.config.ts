import type { NextConfig } from "next";

const tunnelOrigins = [
  'localhost:3000', 
  '0pdwbqq0-3000.uks1.devtunnels.ms', 
  '*.uks1.devtunnels.ms', 
  '*.devtunnels.ms',
  '*.loca.lt'
];

const nextConfig: NextConfig = {
  serverActions: {
    allowedOrigins: tunnelOrigins,
  },
  experimental: {
    serverActions: {
      allowedOrigins: tunnelOrigins,
    },
  },
};

export default nextConfig;
