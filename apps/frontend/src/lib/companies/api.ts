import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type { Company, Farm, UpdateCompanyInput } from "@/lib/companies/types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

export const companiesApi = {
  getMine: () => unwrap<Company>(httpClient.get("/companies/me")),
  updateMine: (body: UpdateCompanyInput) =>
    unwrap<Company>(httpClient.patch("/companies/me", body)),
};

export const farmsApi = {
  list: (includeInactive: boolean) =>
    unwrap<Farm[]>(httpClient.get("/farms", { params: { includeInactive } })),
  create: (body: { name: string; location: string }) =>
    unwrap<Farm>(httpClient.post("/farms", body)),
  update: (id: string, body: { name?: string; location?: string }) =>
    unwrap<Farm>(httpClient.patch(`/farms/${id}`, body)),
  deactivate: (id: string) =>
    unwrap<Farm>(httpClient.patch(`/farms/${id}/deactivate`)),
};
