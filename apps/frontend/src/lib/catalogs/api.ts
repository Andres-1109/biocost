import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type {
  CatalogEndpoint,
  CatalogItem,
  SearchResult,
} from "@/lib/catalogs/types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

/** Typed client for one catalog endpoint (same contract for all four). */
export function catalogApi<T extends CatalogItem>(endpoint: CatalogEndpoint) {
  return {
    list: (includeInactive = false, params: Record<string, string> = {}) =>
      unwrap<T[]>(
        httpClient.get(`/${endpoint}`, {
          params: { ...params, includeInactive },
        }),
      ),
    search: (q: string, params: Record<string, string> = {}) =>
      unwrap<SearchResult<T>>(
        httpClient.get(`/${endpoint}/search`, { params: { ...params, q } }),
      ),
    create: (body: Partial<T> & { nombre: string }) =>
      unwrap<T>(httpClient.post(`/${endpoint}`, body)),
    update: (id: string, body: Partial<T>) =>
      unwrap<T>(httpClient.patch(`/${endpoint}/${id}`, body)),
    setActive: (id: string, active: boolean) =>
      unwrap<T>(
        httpClient.patch(
          `/${endpoint}/${id}/${active ? "activate" : "deactivate"}`,
        ),
      ),
    priceHistory: <H>(id: string) =>
      unwrap<H>(httpClient.get(`/${endpoint}/${id}/price-history`)),
  };
}

export const catalogQueryKey = (endpoint: CatalogEndpoint) => [
  "catalog",
  endpoint,
];
