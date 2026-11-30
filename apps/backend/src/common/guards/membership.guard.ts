import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../auth/auth.types.js';
import {
  ALLOW_SELECTION_TOKEN_KEY,
  IS_PUBLIC_KEY,
} from '../decorators/auth.decorators.js';

/**
 * Global guard, runs after JwtAuthGuard. Requires the token to be scoped to a
 * membership and rejects any request that names a different company in its
 * params, query, or body. companyId/role come straight from the verified JWT
 * (no DB roundtrip); services must still filter every query by
 * `membership.companyId` — this guard is the second line, not the only one.
 */
@Injectable()
export class MembershipGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) ||
      this.reflector.getAllAndOverride<boolean>(
        ALLOW_SELECTION_TOKEN_KEY,
        targets,
      )
    ) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const membership = request.auth?.membership;
    if (!membership) {
      throw new ForbiddenException('Selecciona una empresa para continuar');
    }

    const claimed = [
      request.params?.companyId,
      (request.query as Record<string, unknown> | undefined)?.companyId,
      (request.body as Record<string, unknown> | undefined)?.companyId,
    ].filter((value) => value !== undefined);

    if (claimed.some((companyId) => companyId !== membership.companyId)) {
      throw new ForbiddenException('No tienes acceso a esta empresa');
    }
    return true;
  }
}
