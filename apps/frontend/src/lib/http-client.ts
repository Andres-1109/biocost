import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from "axios";
import {
  getAccessToken,
  getActiveMembershipId,
  setAccessToken,
} from "@/lib/auth/token-store";
import {
  reportApiResponse,
  reportNetworkFailure,
} from "@/lib/offline/connectivity";

// Render's free tier sleeps after ~15 min idle; a cold start can take 30-60s.
export const REQUEST_TIMEOUT_MS = 60_000;
// Show a loading indicator only if a request outlives this threshold.
export const SLOW_REQUEST_THRESHOLD_MS = 2_500;

type RetryableConfig = InternalAxiosRequestConfig & {
  _retried?: boolean;
  _authRetried?: boolean;
};

export interface ApiSuccess<T> {
  success: true;
  data: T;
  timestamp: string;
}

export interface ApiError {
  success: false;
  message: string;
  statusCode: number;
  path: string;
  timestamp: string;
}

type SlowListener = (isSlow: boolean) => void;

const listeners = new Set<SlowListener>();
let pending = 0;
let slowCount = 0;

function emit() {
  const isSlow = slowCount > 0;
  listeners.forEach((listener) => listener(isSlow));
}

/** Subscribe to "a request is taking suspiciously long" (e.g. cold start). */
export function onSlowRequestChange(listener: SlowListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const timers = new WeakMap<object, ReturnType<typeof setTimeout>>();
const flaggedSlow = new WeakSet<object>();

function startTracking(config: InternalAxiosRequestConfig) {
  pending += 1;
  timers.set(
    config,
    setTimeout(() => {
      flaggedSlow.add(config);
      slowCount += 1;
      emit();
    }, SLOW_REQUEST_THRESHOLD_MS),
  );
}

function stopTracking(config: InternalAxiosRequestConfig | undefined) {
  if (!config) return;
  const timer = timers.get(config);
  if (timer) clearTimeout(timer);
  timers.delete(config);
  pending = Math.max(0, pending - 1);
  if (flaggedSlow.delete(config)) {
    slowCount = Math.max(0, slowCount - 1);
    emit();
  }
}

export function hasPendingRequests(): boolean {
  return pending > 0;
}

function isRetryable(error: AxiosError): boolean {
  // Timeout or network failure only (no HTTP response received).
  return !error.response && error.code !== "ERR_CANCELED";
}

// --- Session refresh ------------------------------------------------------

/** Auth endpoints whose 401 means "bad credentials", not "token expired". */
const NO_REFRESH_PATHS = [
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/select-membership",
];

type SessionListener = (session: unknown | null) => void;
const sessionListeners = new Set<SessionListener>();

/**
 * Notified whenever the client refreshes the session on its own (new access
 * token + membership) or the refresh fails (null). The AuthProvider listens.
 */
export function onSessionRefreshed(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

let refreshInFlight: Promise<string | null> | null = null;
let lastRefreshUnreachable = false;

/**
 * True when the last refresh got no answer at all (offline / server down),
 * as opposed to the server rejecting the session. The app keeps an offline
 * session in the first case instead of signing the user out.
 */
export function lastRefreshWasUnreachable(): boolean {
  return lastRefreshUnreachable;
}

/**
 * Exchanges the refresh cookie for a new access token. Concurrent callers
 * share one request, since the server rotates (invalidates) the cookie.
 */
export function refreshSession(): Promise<string | null> {
  refreshInFlight ??= httpClient
    .post<ApiSuccess<{ accessToken: string }>>("/auth/refresh")
    .then(({ data }) => {
      lastRefreshUnreachable = false;
      setAccessToken(data.data.accessToken);
      sessionListeners.forEach((listener) => listener(data.data));
      return data.data.accessToken;
    })
    .catch((error: unknown) => {
      setAccessToken(null);
      lastRefreshUnreachable = axios.isAxiosError(error) && !error.response;
      // Unreachable is not "signed out": nothing to broadcast.
      if (!lastRefreshUnreachable) {
        sessionListeners.forEach((listener) => listener(null));
      }
      return null;
    })
    .finally(() => {
      refreshInFlight = null;
    });
  return refreshInFlight;
}

// --------------------------------------------------------------------------

export function createHttpClient(baseURL?: string): AxiosInstance {
  const client = axios.create({
    baseURL: baseURL ?? process.env.NEXT_PUBLIC_API_URL,
    timeout: REQUEST_TIMEOUT_MS,
    withCredentials: true,
  });

  client.interceptors.request.use((config) => {
    startTracking(config);
    const token = getAccessToken();
    if (token && !config.headers.Authorization) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const membershipId = getActiveMembershipId();
    if (membershipId) config.headers["X-Biocost-Membership"] = membershipId;
    return config;
  });

  client.interceptors.response.use(
    (response) => {
      stopTracking(response.config);
      reportApiResponse(response.data);
      return response;
    },
    async (error: AxiosError) => {
      const config = error.config as RetryableConfig | undefined;
      stopTracking(config);
      if (!error.response) reportNetworkFailure();

      if (config && !config._retried && isRetryable(error)) {
        config._retried = true;
        return client.request(config);
      }

      // Expired access token: refresh once, then replay the request.
      const isAuthPath = NO_REFRESH_PATHS.some((path) =>
        config?.url?.startsWith(path),
      );
      if (
        config &&
        error.response?.status === 401 &&
        !config._authRetried &&
        !isAuthPath
      ) {
        config._authRetried = true;
        const token = await refreshSession();
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
          return client.request(config);
        }
      }
      throw error;
    },
  );

  return client;
}

export const httpClient = createHttpClient();

/** User-facing message from an API/network error. */
export function getErrorMessage(
  error: unknown,
  fallback = "Ocurrió un error. Intenta de nuevo.",
): string {
  if (axios.isAxiosError(error)) {
    const message = (error.response?.data as Partial<ApiError> | undefined)
      ?.message;
    if (message) return message;
    if (!error.response)
      return "Sin conexión con el servidor. Intenta de nuevo.";
  }
  return fallback;
}
