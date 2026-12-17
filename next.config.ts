import type { NextConfig } from "next";

const devTunnelOrigins =
  process.env.NODE_ENV !== "production"
    ? ["localhost:3000", "*.devtunnels.ms", "*.loca.lt"]
    : undefined;

const nextConfig: NextConfig = {
  ...(devTunnelOrigins
    ? {
        experimental: {
          serverActions: {
            allowedOrigins: devTunnelOrigins,
          },
        },
      }
    : {}),
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
