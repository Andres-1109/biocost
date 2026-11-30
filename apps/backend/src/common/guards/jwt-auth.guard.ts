import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type {
  AccessTokenPayload,
  AuthenticatedRequest,
  SelectionTokenPayload,
} from '../auth/auth.types.js';
import {
  ALLOW_SELECTION_TOKEN_KEY,
  IS_PUBLIC_KEY,
} from '../decorators/auth.decorators.js';

/**
 * Global guard: every route requires a valid bearer access token unless
 * marked @Public(). Purely stateless (signature + expiry), no DB roundtrip.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractBearer(request);
    if (!token) throw new UnauthorizedException('No has iniciado sesión');

    let payload: AccessTokenPayload | SelectionTokenPayload;
    try {
      payload = await this.jwt.verifyAsync(token, {
        secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }

    if (payload.type === 'access') {
      request.auth = {
        userId: payload.sub,
        sessionId: payload.sid,
        membership: {
          membershipId: payload.membershipId,
          companyId: payload.companyId,
          role: payload.role,
        },
      };
      return true;
    }

    const allowsSelection = this.reflector.getAllAndOverride<boolean>(
      ALLOW_SELECTION_TOKEN_KEY,
      targets,
    );
    if (payload.type === 'selection' && allowsSelection) {
      request.auth = { userId: payload.sub };
      return true;
    }

    throw new UnauthorizedException('Sesión inválida o expirada');
  }

  private extractBearer(request: AuthenticatedRequest): string | null {
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    return scheme === 'Bearer' && token ? token : null;
  }
}
