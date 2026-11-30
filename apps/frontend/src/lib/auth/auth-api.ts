import { httpClient, type ApiSuccess } from "@/lib/http-client";
import type {
  LoginResponse,
  MeResponse,
  MemberView,
  SessionResponse,
} from "@/lib/auth/types";

const unwrap = <T>(promise: Promise<{ data: ApiSuccess<T> }>) =>
  promise.then(({ data }) => data.data);

export const authApi = {
  register: (body: {
    name: string;
    email: string;
    password: string;
    companyName: string;
  }) => unwrap<SessionResponse>(httpClient.post("/auth/register", body)),

  login: (body: { email: string; password: string }) =>
    unwrap<LoginResponse>(httpClient.post("/auth/login", body)),

  /** Pass `selectionToken` right after login; omit it to switch company. */
  selectMembership: (membershipId: string, selectionToken?: string) =>
    unwrap<SessionResponse>(
      httpClient.post(
        "/auth/select-membership",
        { membershipId },
        selectionToken
          ? { headers: { Authorization: `Bearer ${selectionToken}` } }
          : undefined,
      ),
    ),

  me: () => unwrap<MeResponse>(httpClient.get("/auth/me")),

  logout: () => httpClient.post("/auth/logout"),

  forgotPassword: (email: string) =>
    unwrap<{ message: string }>(
      httpClient.post("/auth/forgot-password", { email }),
    ),

  resetPassword: (token: string, password: string) =>
    unwrap<{ message: string }>(
      httpClient.post("/auth/reset-password", { token, password }),
    ),

  changePassword: (currentPassword: string, newPassword: string) =>
    unwrap<{ message: string }>(
      httpClient.patch("/auth/change-password", {
        currentPassword,
        newPassword,
      }),
    ),
};

export const membershipsApi = {
  list: () => unwrap<MemberView[]>(httpClient.get("/memberships")),

  createOperator: (body: { email: string; name?: string; password?: string }) =>
    unwrap<MemberView>(httpClient.post("/memberships", body)),

  deactivate: (id: string) =>
    unwrap<MemberView>(httpClient.patch(`/memberships/${id}/deactivate`)),

  setDashboardAccess: (id: string, puedeVerDashboard: boolean) =>
    unwrap<MemberView>(
      httpClient.patch(`/memberships/${id}/dashboard-access`, {
        puedeVerDashboard,
      }),
    ),

  revokeSessions: (id: string) =>
    unwrap<{ revokedSessions: number }>(
      httpClient.post(`/memberships/${id}/revoke-sessions`),
    ),
};
