import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type { Cycle, CycleFilters } from "@/lib/cycles/types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

export const cyclesApi = {
  list: (filters: CycleFilters) =>
    unwrap<Cycle[]>(
      httpClient.get("/cycles", {
        // Empty values are dropped so the backend never sees "farmId=".
        params: Object.fromEntries(
          Object.entries(filters).filter(([, value]) => value),
        ),
      }),
    ),
  create: (body: { farmId: string; name: string; fechaSiembra: string }) =>
    unwrap<Cycle>(httpClient.post("/cycles", body)),
  close: (id: string, fechaCosecha: string) =>
    unwrap<Cycle>(httpClient.patch(`/cycles/${id}/close`, { fechaCosecha })),
};
