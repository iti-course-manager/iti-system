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
          ...(process.env.NODE_ENV === "production"
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
          {
            // 'unsafe-inline' is required by Next.js hydration + the inline
            // no-flash theme script; tighten once nonces are plumbed through.
            key: "Content-Security-Policy",
            value:
              "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
