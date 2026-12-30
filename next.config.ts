import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV !== "production";

const devTunnelOrigins = isDev
  ? ["localhost:3000", "*.devtunnels.ms", "*.loca.lt"]
  : undefined;

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws: wss:" : ""}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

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
          ...(!isDev
            ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
            : []),
          {
            // 'unsafe-inline' is required by Next.js hydration + the inline
            // no-flash theme script; tighten once nonces are plumbed through.
            // 'unsafe-eval' and ws:/wss: are dev-only (Next.js/React dev runtime & HMR).
            key: "Content-Security-Policy",
            value: contentSecurityPolicy,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
