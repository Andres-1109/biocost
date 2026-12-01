"use client";

import { useEffect } from "react";
import "@/lib/offline/install";

/**
 * Registers the Workbox service worker (HU-28). Production only: in
 * `next dev` a caching worker would serve stale bundles while coding.
 */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch((error) => console.warn("Service worker not registered", error));
  }, []);
  return null;
}
