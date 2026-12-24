import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-verify/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "*.tsbuildinfo",
    // Tooling, docs, static assets, and local runtime data:
    ".opencode/**",
    ".ai-sync/**",
    ".prompts/**",
    ".sops/**",
    ".vercel/**",
    "graphify-out/**",
    "docs/**",
    "public/**",
    "uploads/**",
    "data/**",
    "*.db.json",
    "fix*.js",
  ]),
]);

export default eslintConfig;
