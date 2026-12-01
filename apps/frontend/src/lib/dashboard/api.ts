import axios from "axios";
import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type { DashboardData, DashboardFilters } from "./types";

export const dashboardApi = {
  kpis: (filters: DashboardFilters) =>
    httpClient
      .get<ApiSuccess<DashboardData>>("/dashboard/kpis", {
        params: Object.fromEntries(
          Object.entries(filters).filter(
            ([, v]) => v !== undefined && v !== "",
          ),
        ),
      })
      .then(({ data }) => data.data),
};

export type ExportFormat = "pdf" | "excel";

const fileNameOf = (cycleName: string, format: ExportFormat) =>
  `biocost-${
    cycleName
      .normalize("NFD")
      .replace(/\p{Diacritic}/gu, "")
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "ciclo"
  }.${format === "pdf" ? "pdf" : "xlsx"}`;

/**
 * Downloads a cycle report (HU-26). Goes through the shared client so the
 * access token, cold-start timeout and refresh-on-401 all apply.
 */
export async function downloadCycleReport(
  cycleId: string,
  cycleName: string,
  format: ExportFormat,
): Promise<void> {
  try {
    const { data } = await httpClient.get<Blob>(
      `/cycles/${cycleId}/export/${format}`,
      { responseType: "blob" },
    );
    const url = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileNameOf(cycleName, format);
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  } catch (error) {
    // Error bodies arrive as a Blob too: surface the API's message.
    if (axios.isAxiosError(error) && error.response?.data instanceof Blob) {
      const text = await error.response.data.text();
      try {
        error.response.data = JSON.parse(text);
      } catch {
        // Not JSON: keep the generic message.
      }
    }
    throw error;
  }
}
