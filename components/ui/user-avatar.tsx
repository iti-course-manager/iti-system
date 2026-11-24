"use client";

import { useState } from "react";

export { avatarUrlFor } from "@/lib/userProfile";

const SIZES: Record<string, string> = {
  xs: "h-7 w-7 text-xs",
  sm: "h-8 w-8 text-sm",
  md: "h-10 w-10 text-sm",
  lg: "h-20 w-20 text-3xl",
};

export function UserAvatar({
  src,
  name,
  email,
  size = "md",
  className = "",
}: {
  src?: string | null;
  name?: string | null;
  email?: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  // A transient 404/401 must not latch forever: forget the failure whenever
  // the URL changes (conditional render-time adjustment, not an effect).
  const [prevSrc, setPrevSrc] = useState(src);
  if (src !== prevSrc) {
    setPrevSrc(src);
    if (failed) setFailed(false);
  }
  const initial = (name?.trim() || email?.trim() || "?").charAt(0).toUpperCase() || "?";
  const shape = `flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${SIZES[size]} ${className}`;

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- same-origin authenticated route; next/image cannot forward session cookies to it
      <img
        src={src}
        alt={name || email || "Profile photo"}
        onError={() => setFailed(true)}
        className={`${shape} bg-white/[0.04] object-cover`}
        loading="lazy"
      />
    );
  }

  return (
    <span
      className={`${shape} bg-gradient-to-br from-itiAccent to-black font-bold text-white shadow-[0_0_16px_-4px_color-mix(in_srgb,var(--theme-accent)_80%,transparent)]`}
    >
      {initial}
    </span>
  );
}
