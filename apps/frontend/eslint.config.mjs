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
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generated service worker + vendored Workbox runtime.
    "public/sw.js",
    "public/workbox-v*/**",
  ]),
  {
    // Service worker source: plain JS in the worker global scope.
    files: ["scripts/sw-template.js"],
    languageOptions: {
      globals: { self: "readonly", caches: "readonly", workbox: "readonly" },
    },
  },
]);

export default eslintConfig;
