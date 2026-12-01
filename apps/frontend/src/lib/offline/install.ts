import { useSyncExternalStore } from "react";

/** Chrome/Edge/Android's deferred install prompt (not in the DOM typings). */
interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState =
  | { kind: "installed" }
  | { kind: "available" } // browser prompt ready
  | { kind: "ios" } // Safari: manual "Add to Home Screen"
  | { kind: "unavailable" };

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let state: InstallState = { kind: "unavailable" };
const listeners = new Set<() => void>();

function compute(): InstallState {
  if (installed) return { kind: "installed" };
  if (deferred) return { kind: "available" };
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) && !/CriOS|FxiOS/.test(ua);
  return ios ? { kind: "ios" } : { kind: "unavailable" };
}

function refresh() {
  const next = compute();
  if (next.kind !== state.kind) {
    state = next;
    listeners.forEach((listener) => listener());
  }
}

// Captured at module load: the event can fire before any component mounts.
if (typeof window !== "undefined") {
  installed =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // shown from our own button instead
    deferred = event as BeforeInstallPromptEvent;
    refresh();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    refresh();
  });
  state = compute();
}

/** Opens the browser's install dialog (HU-27). */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  await event.prompt();
  const { outcome } = await event.userChoice;
  refresh();
  return outcome === "accepted";
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const UNAVAILABLE: InstallState = { kind: "unavailable" };

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => UNAVAILABLE,
  );
}
