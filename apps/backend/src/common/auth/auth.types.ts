import type { Request } from 'express';
import type { MembershipRole } from '../../modules/memberships/entities/membership.entity.js';

/** Access token: scoped to exactly one membership (INSTRUCTIONS.md Section 5). */
export interface AccessTokenPayload {
  sub: string;
  membershipId: string;
  companyId: string;
  role: MembershipRole;
  /** RefreshToken row id of the session that issued this token. */
  sid: string;
  type: 'access';
}

/**
 * Short-lived token returned by login when the user has several active
 * memberships; it only authorizes POST /auth/select-membership.
 */
export interface SelectionTokenPayload {
  sub: string;
  type: 'selection';
}

export interface RefreshTokenPayload {
  sub: string;
  membershipId: string;
  sid: string;
  type: 'refresh';
}

export interface ActiveMembership {
  membershipId: string;
  companyId: string;
  role: MembershipRole;
}

/** What the guards attach to the request after verifying the bearer token. */
export interface RequestAuth {
  userId: string;
  /** Absent for selection tokens. */
  sessionId?: string;
  membership?: ActiveMembership;
}

export type AuthenticatedRequest = Request & { auth?: RequestAuth };
