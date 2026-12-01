// Builds public/sw.js after `next build` (HU-28). Next 16 builds with
// Turbopack, which next-pwa's webpack plugin can't hook into, so Workbox is
// used directly: copy its runtime next to the app and inject the precache
// manifest (hashed static assets + this build's prerendered screens).
// Deep imports: the package index also loads generateSW's rollup bundler,
// whose native binary isn't needed here (and some Windows policies block it).
import workboxCopy from "workbox-build/build/lib/copy-workbox-libraries.js";
import workboxInject from "workbox-build/build/inject-manifest.js";

const { copyWorkboxLibraries } = workboxCopy;
const { injectManifest } = workboxInject;
import {
  existsSync,
  readFileSync,
  rmSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// Same env files `next build` reads (real env vars win, e.g. on Vercel).
for (const file of [
  ".env.production.local",
  ".env.local",
  ".env.production",
  ".env",
]) {
  if (existsSync(join(root, file))) process.loadEnvFile(join(root, file));
}
const publicDir = join(root, "public");
const buildId = readFileSync(join(root, ".next", "BUILD_ID"), "utf8").trim();
const apiOrigin = new URL(
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
).origin;

// Screens whose prerendered shell works offline (client-side data).
const SCREENS = [
  "/offline",
  "/login",
  "/select-membership",
  "/dashboard",
  "/transactions",
  "/inventory",
  "/cycles",
  "/farms",
  "/catalogs",
  "/companies",
  "/operators",
  "/settings",
  "/audit",
];

for (const entry of readdirSync(publicDir)) {
  if (entry.startsWith("workbox-v"))
    rmSync(join(publicDir, entry), { recursive: true });
}
const workboxDir = await copyWorkboxLibraries(publicDir);

const template = join(root, ".next", "sw-template.js");
writeFileSync(
  template,
  readFileSync(join(root, "scripts", "sw-template.js"), "utf8")
    .replaceAll("__WORKBOX_DIR__", workboxDir)
    .replaceAll("__API_ORIGIN__", apiOrigin),
);

const { count, size, warnings } = await injectManifest({
  swSrc: template,
  swDest: join(publicDir, "sw.js"),
  globDirectory: join(root, ".next", "static"),
  globPatterns: ["**/*.{js,css,woff2}"],
  modifyURLPrefix: { "": "/_next/static/" },
  additionalManifestEntries: [
    ...SCREENS.map((url) => ({ url, revision: buildId })),
    { url: "/manifest.webmanifest", revision: buildId },
    { url: "/icons/icon-192.png", revision: buildId },
    { url: "/icons/icon-512.png", revision: buildId },
    { url: "/brand/biocost-logo.png", revision: buildId },
  ],
  maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
});
warnings.forEach((w) => console.warn("[sw]", w));
console.log(
  `[sw] public/sw.js: ${count} precached entries (${(size / 1024).toFixed(0)} KiB), API ${apiOrigin}`,
);
