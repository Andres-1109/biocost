/* global importScripts, workbox */
// Biocost service worker (HU-28), built by scripts/build-sw.mjs after
// `next build`: Workbox injects the precache manifest and the placeholders
// below are replaced. Plain JS on purpose — it runs outside the app bundle.

importScripts("/__WORKBOX_DIR__/workbox-sw.js");
workbox.setConfig({ modulePathPrefix: "/__WORKBOX_DIR__/", debug: false });

const API_ORIGIN = "__API_ORIGIN__";
const API_CACHE = "biocost-api";
const PAGES_CACHE = "biocost-pages";
const OFFLINE_PAGE = "/offline";

const { precacheAndRoute, cleanupOutdatedCaches, matchPrecache } =
  workbox.precaching;
const { registerRoute, setCatchHandler } = workbox.routing;
const { NetworkFirst } = workbox.strategies;
const { ExpirationPlugin } = workbox.expiration;

self.skipWaiting();
workbox.core.clientsClaim();
cleanupOutdatedCaches();

// App shell: hashed JS/CSS, icons and the prerendered screens of this build.
precacheAndRoute(self.__WB_MANIFEST, {
  // /transactions?x=1 still resolves to the cached /transactions shell.
  ignoreURLParametersMatching: [/.*/],
});

// --- API reads: latest historial / inventario / catalogs -------------------
// Network first, so online users always see fresh data; the cached copy is
// only used when the network fails. Responses are company data, so every
// cache key carries the active membership (sent by the app as a header):
// switching company or user on the same device never shows another's data.
const EXCLUDED = [/^\/health/, /^\/files\//, /\/export\//, /^\/auth\/(?!me$)/];

const membershipKeyPlugin = {
  cacheKeyWillBeUsed: async ({ request }) => {
    const membership = request.headers.get("x-biocost-membership") || "none";
    const url = new URL(request.url);
    url.searchParams.set("__membership", membership);
    return url.toString();
  },
};

const onlySuccessfulJson = {
  cacheWillUpdate: async ({ request, response }) =>
    response &&
    response.status === 200 &&
    request.headers.get("x-biocost-membership")
      ? response
      : null,
};

// Marks a cached answer so the app can show "offline — data from <time>":
// the envelope's own `timestamp` is when the server produced it.
const markServedFromCache = {
  cachedResponseWillBeUsed: async ({ cachedResponse }) => {
    if (!cachedResponse) return null;
    try {
      const body = await cachedResponse.clone().json();
      return new Response(JSON.stringify({ ...body, servedFromCache: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    } catch {
      return cachedResponse;
    }
  },
};

registerRoute(
  ({ url, request }) =>
    url.origin === API_ORIGIN &&
    request.method === "GET" &&
    !EXCLUDED.some((pattern) => pattern.test(url.pathname)),
  new NetworkFirst({
    cacheName: API_CACHE,
    plugins: [
      membershipKeyPlugin,
      onlySuccessfulJson,
      markServedFromCache,
      new ExpirationPlugin({ maxEntries: 300, maxAgeSeconds: 30 * 24 * 3600 }),
    ],
  }),
);

// Screens not precached (e.g. /cycles/<id>): last visited copy.
registerRoute(
  ({ request, url }) =>
    request.mode === "navigate" && url.origin === self.location.origin,
  new NetworkFirst({
    cacheName: PAGES_CACHE,
    plugins: [new ExpirationPlugin({ maxEntries: 50 })],
  }),
);

// Nothing cached for a screen: the offline page instead of the browser error.
setCatchHandler(async ({ request }) => {
  if (request.mode === "navigate") {
    return (await matchPrecache(OFFLINE_PAGE)) || Response.error();
  }
  return Response.error();
});

// The app clears company data on logout.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_API_CACHE") {
    event.waitUntil(caches.delete(API_CACHE));
  }
});
