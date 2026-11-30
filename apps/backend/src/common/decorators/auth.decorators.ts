import {
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type {
  ActiveMembership,
  AuthenticatedRequest,
} from '../auth/auth.types.js';
import type { MembershipRole } from '../../modules/memberships/entities/membership.entity.js';

export const IS_PUBLIC_KEY = 'isPublic';
export const ALLOW_SELECTION_TOKEN_KEY = 'allowSelectionToken';
export const ROLES_KEY = 'roles';

/** Skips authentication entirely. */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/**
 * Also accepts the pre-membership selection token issued by login (used by
 * POST /auth/select-membership).
 */
export const AllowSelectionToken = () =>
  SetMetadata(ALLOW_SELECTION_TOKEN_KEY, true);

/** Restricts a route to the given roles in the active membership. */
export const Roles = (...roles: MembershipRole[]) =>
  SetMetadata(ROLES_KEY, roles);

export interface CurrentUserData {
  userId: string;
  sessionId?: string;
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): CurrentUserData => {
    const { auth } = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!auth) throw new UnauthorizedException();
    return { userId: auth.userId, sessionId: auth.sessionId };
  },
);

/** The membership (company + role) the current token is scoped to. */
export const CurrentMembership = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ActiveMembership => {
    const { auth } = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!auth?.membership) {
      throw new ForbiddenException('Selecciona una empresa para continuar');
    }
    return auth.membership;
  },
);
