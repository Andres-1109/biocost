// Renders the PWA icons from one SVG in the brand palette (INSTRUCTIONS.md
// Section 15): a silver jumping fish with bubbles on sign-blue. The wide
// carved-wood logo doesn't read at icon size, so the icon is its own mark.
// Run once after changing the artwork: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const out = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "icons",
);
mkdirSync(out, { recursive: true });

/** `inset` shrinks the artwork into the maskable safe zone (80% circle). */
const svg = ({ inset = 0, rounded = true } = {}) => {
  const s = 1 - inset * 2;
  const t = 512 * inset;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#5CA8DE"/><stop offset="1" stop-color="#2B78AD"/>
    </linearGradient>
    <linearGradient id="fish" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F5F5F0"/><stop offset="1" stop-color="#B9C2C6"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#bg)"/>
  <g transform="translate(${t} ${t}) scale(${s})">
    <g fill="#DFF0FA">
      <circle cx="128" cy="140" r="22" opacity="0.9"/>
      <circle cx="176" cy="92" r="13" opacity="0.8"/>
      <circle cx="96" cy="84" r="9" opacity="0.7"/>
      <circle cx="404" cy="396" r="16" opacity="0.7"/>
    </g>
    <g transform="rotate(-24 256 280)">
      <path d="M118 280 C 170 196, 320 186, 378 262 C 320 352, 170 360, 118 280 Z" fill="url(#fish)" stroke="#2E2E2E" stroke-width="8" stroke-linejoin="round"/>
      <path d="M372 262 L 446 206 L 430 278 L 448 344 Z" fill="url(#fish)" stroke="#2E2E2E" stroke-width="8" stroke-linejoin="round"/>
      <path d="M232 214 C 252 182, 296 176, 316 198" fill="none" stroke="#2E2E2E" stroke-width="8" stroke-linecap="round"/>
      <path d="M196 236 C 210 262, 210 296, 196 322" fill="none" stroke="#2E2E2E" stroke-width="7" stroke-linecap="round"/>
      <g fill="none" stroke="#2E2E2E" stroke-width="4" stroke-linecap="round" opacity="0.55">
        <path d="M244 250 q 14 12 0 24"/><path d="M276 246 q 14 14 0 28"/><path d="M308 250 q 14 12 0 24"/>
        <path d="M260 292 q 14 12 0 24"/><path d="M292 290 q 14 12 0 24"/>
      </g>
      <circle cx="160" cy="266" r="12" fill="#2E2E2E"/>
      <circle cx="156" cy="262" r="4" fill="#F5F5F0"/>
    </g>
  </g>
</svg>`;
};

const render = (name, size, options) =>
  sharp(Buffer.from(svg(options)))
    .resize(size, size)
    .png()
    .toFile(join(out, name));

await Promise.all([
  render("icon-192.png", 192),
  render("icon-512.png", 512),
  render("maskable-512.png", 512, { inset: 0.1, rounded: false }),
  render("apple-touch-icon.png", 180, { rounded: false }),
]);
console.log("icons written to", out);
