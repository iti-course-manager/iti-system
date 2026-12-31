---
name: tailwind-v4
description: Tailwind CSS v4 in this repo — CSS-first config, @theme, data-theme dark/light/system theming. Use when styling components, changing theme tokens, or editing app/globals.css.
---

# Tailwind v4 (this repo)

- Tailwind is CSS-first: `@import "tailwindcss"` in `app/globals.css` via `@tailwindcss/postcss`. There is no `tailwind.config` — theme lives in CSS (`@theme inline { ... }` in `globals.css`).
- Dark mode is attribute-based, not class-based: `@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *))`. Persisted theme via `data-theme` on `<html>` (`lib/theme.ts`); supports dark/light/system.
- Design language: dark red/black glassmorphism — reuse existing utilities/classes in `globals.css` (e.g. `.glass-panel`, `.field-dark`, `.btn-blood`, `.mesh-crimson`, `.text-gradient-blood`) and CSS variables (`var(--text)`, `var(--muted)`) instead of hardcoding colors.
- Motion: framer-motion wrappers (`MotionCard`, `BentoTile` in `components/ui/`) — keep server/client boundary (serializable props only).
- Verify visually in both themes if you touch tokens; run `npm run lint` on touched files.
