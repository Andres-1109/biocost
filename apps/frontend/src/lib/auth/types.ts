export type MembershipRole = "ADMIN" | "OPERADOR";

export interface MembershipSummary {
  membershipId: string;
  companyId: string;
  companyName: string;
  role: MembershipRole;
  puedeVerDashboard: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

/** Body of every endpoint that starts or rotates a session. */
export interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
  membership: MembershipSummary;
}

export type LoginResponse =
  | ({ requiresMembershipSelection: false } & SessionResponse)
  | {
      requiresMembershipSelection: true;
      selectionToken: string;
      memberships: MembershipSummary[];
    };

export interface MeResponse {
  user: AuthUser;
  membership: MembershipSummary;
  memberships: MembershipSummary[];
}

export interface MemberView {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: MembershipRole;
  puedeVerDashboard: boolean;
  isActive: boolean;
  createdAt: string;
}
