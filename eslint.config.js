import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";
import hooksFirst from "./scripts/eslint/hooks-first.mjs";

export default defineConfig(
  { ignores: ["companion-app/**", "dist/**", "node_modules/**", "backups/**", ".claude/**", ".wrangler/**", "src/generated/**", "mobile/.expo/**", "mobile/node_modules/**"] },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  // the phone apps: hooks above every early return (scripts/eslint/hooks-first.mjs)
  { files: ["mobile/**/*.tsx", "mobile/**/*.ts"], plugins: { app: { rules: { "hooks-first": hooksFirst } } }, rules: { "app/hooks-first": "error" } },
  { files: ["worker/**/*.mjs"], languageOptions: { globals: { Request: "readonly", Response: "readonly", Headers: "readonly", HTMLRewriter: "readonly", TransformStream: "readonly" } } },
  { files: ["site/**/*.js"], languageOptions: { globals: { document: "readonly", window: "readonly", navigator: "readonly", URL: "readonly" } } },
  {
    ignores: ["dist/**", "companion-app/**", "node_modules/**", "prisma/migrations/**"],
    languageOptions: {
      globals: {
        Buffer: "readonly",
        AbortSignal: "readonly",
        AbortController: "readonly",
        TextEncoder: "readonly",
        clearInterval: "readonly",
        clearTimeout: "readonly",
        console: "readonly",
        fetch: "readonly",
        process: "readonly",
        setInterval: "readonly",
        setTimeout: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        structuredClone: "readonly"
      }
    }
  },
  { files: ["companion/**/*.mjs"], languageOptions: { globals: { TextDecoder: "readonly" } } }
);
