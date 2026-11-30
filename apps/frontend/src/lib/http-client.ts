import axios, {
  AxiosError,
  AxiosInstance,
  InternalAxiosRequestConfig,
} from 'axios';

// Render's free tier sleeps after ~15 min idle; a cold start can take 30-60s.
export const REQUEST_TIMEOUT_MS = 60_000;
// Show a loading indicator only if a request outlives this threshold.
export const SLOW_REQUEST_THRESHOLD_MS = 2_500;

type RetryableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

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
  return !error.response && error.code !== 'ERR_CANCELED';
}

export function createHttpClient(baseURL?: string): AxiosInstance {
  const client = axios.create({
    baseURL: baseURL ?? process.env.NEXT_PUBLIC_API_URL,
    timeout: REQUEST_TIMEOUT_MS,
    withCredentials: true,
  });

  client.interceptors.request.use((config) => {
    startTracking(config);
    return config;
  });

  client.interceptors.response.use(
    (response) => {
      stopTracking(response.config);
      return response;
    },
    async (error: AxiosError) => {
      const config = error.config as RetryableConfig | undefined;
      stopTracking(config);

      if (config && !config._retried && isRetryable(error)) {
        config._retried = true;
        return client.request(config);
      }
      throw error;
    },
  );

  return client;
}

export const httpClient = createHttpClient();
