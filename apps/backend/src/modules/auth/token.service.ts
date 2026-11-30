import { createHash, randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, IsNull, Not, Repository } from 'typeorm';
import type {
  AccessTokenPayload,
  RefreshTokenPayload,
  SelectionTokenPayload,
} from '../../common/auth/auth.types.js';
import { durationToMs } from '../../common/utils/duration.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { RefreshToken } from './entities/refresh-token.entity.js';

const SELECTION_TOKEN_TTL = '5m';

export interface IssuedSession {
  accessToken: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
}

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

/** Issues, rotates, and revokes the membership-scoped token pair. */
@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlMs: number;
  private readonly refreshTtlMs: number;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
  ) {
    this.accessSecret = config.get<string>('JWT_ACCESS_SECRET')!;
    this.refreshSecret = config.get<string>('JWT_REFRESH_SECRET')!;
    this.accessTtlMs = durationToMs(
      config.get<string>('JWT_ACCESS_EXPIRES_IN') ?? '15m',
    );
    this.refreshTtlMs = durationToMs(
      config.get<string>('JWT_REFRESH_EXPIRES_IN') ?? '7d',
    );
  }

  get refreshTtl(): number {
    return this.refreshTtlMs;
  }

  /** Starts a new session (RefreshToken row) scoped to `membership`. */
  async issueSession(
    membership: Pick<Membership, 'id' | 'userId' | 'companyId' | 'role'>,
    manager?: EntityManager,
  ): Promise<IssuedSession> {
    const repository = manager
      ? manager.getRepository(RefreshToken)
      : this.refreshTokens;
    const sessionId = randomUUID();
    const refreshExpiresAt = new Date(Date.now() + this.refreshTtlMs);

    const refreshToken = await this.jwt.signAsync(
      {
        sub: membership.userId,
        membershipId: membership.id,
        sid: sessionId,
        type: 'refresh',
      } satisfies RefreshTokenPayload,
      {
        secret: this.refreshSecret,
        expiresIn: Math.floor(this.refreshTtlMs / 1000),
        jwtid: randomUUID(),
      },
    );

    await repository.insert({
      id: sessionId,
      userId: membership.userId,
      membershipId: membership.id,
      tokenHash: sha256(refreshToken),
      expiresAt: refreshExpiresAt,
      revokedAt: null,
    });

    return {
      accessToken: await this.signAccessToken(membership, sessionId),
      expiresIn: Math.floor(this.accessTtlMs / 1000),
      refreshToken,
      refreshExpiresAt,
    };
  }

  signSelectionToken(userId: string): Promise<string> {
    return this.jwt.signAsync(
      { sub: userId, type: 'selection' } satisfies SelectionTokenPayload,
      {
        secret: this.accessSecret,
        expiresIn: durationToMs(SELECTION_TOKEN_TTL) / 1000,
      },
    );
  }

  /**
   * Rotates a refresh token: validates it against the DB (so revocation
   * works), re-checks that its membership is still active, revokes it and
   * issues a new pair for the SAME membership. Row-locked so two concurrent
   * refreshes of one token can't both succeed.
   */
  async rotate(
    rawToken: string,
    manager: EntityManager,
  ): Promise<{ session: IssuedSession; membership: Membership }> {
    const payload = await this.verifyRefreshToken(rawToken);
    const repository = manager.getRepository(RefreshToken);

    const stored = await repository.findOne({
      where: { id: payload.sid },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !stored ||
      stored.revokedAt ||
      stored.expiresAt.getTime() <= Date.now() ||
      stored.tokenHash !== sha256(rawToken)
    ) {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }

    const membership = await manager.getRepository(Membership).findOne({
      where: { id: stored.membershipId, isActive: true },
      relations: { company: true, user: true },
    });
    if (!membership || !membership.company || !membership.user) {
      await repository.update(stored.id, { revokedAt: new Date() });
      throw new UnauthorizedException(
        'Tu acceso a esta empresa fue desactivado',
      );
    }

    await repository.update(stored.id, { revokedAt: new Date() });
    const session = await this.issueSession(membership, manager);
    return { session, membership };
  }

  /** Session id of a refresh token if its signature is valid, else null. */
  async sessionIdOf(rawToken: string): Promise<string | null> {
    try {
      return (await this.verifyRefreshToken(rawToken)).sid;
    } catch {
      return null;
    }
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.refreshTokens.update(
      { id: sessionId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  /** Revokes every active session of a user, optionally keeping one. */
  async revokeUserSessions(
    userId: string,
    exceptSessionId?: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(RefreshToken)
      : this.refreshTokens;
    await repository.update(
      {
        userId,
        revokedAt: IsNull(),
        ...(exceptSessionId ? { id: Not(exceptSessionId) } : {}),
      },
      { revokedAt: new Date() },
    );
  }

  /** Revokes a user's sessions in one company (membership). */
  async revokeMembershipSessions(
    membershipId: string,
    manager?: EntityManager,
  ): Promise<number> {
    const repository = manager
      ? manager.getRepository(RefreshToken)
      : this.refreshTokens;
    const result = await repository.update(
      { membershipId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
    return result.affected ?? 0;
  }

  private signAccessToken(
    membership: Pick<Membership, 'id' | 'userId' | 'companyId' | 'role'>,
    sessionId: string,
  ): Promise<string> {
    return this.jwt.signAsync(
      {
        sub: membership.userId,
        membershipId: membership.id,
        companyId: membership.companyId,
        role: membership.role,
        sid: sessionId,
        type: 'access',
      } satisfies AccessTokenPayload,
      {
        secret: this.accessSecret,
        expiresIn: Math.floor(this.accessTtlMs / 1000),
      },
    );
  }

  private async verifyRefreshToken(
    rawToken: string,
  ): Promise<RefreshTokenPayload> {
    try {
      const payload = await this.jwt.verifyAsync<RefreshTokenPayload>(
        rawToken,
        { secret: this.refreshSecret },
      );
      if (payload.type !== 'refresh') throw new Error('wrong token type');
      return payload;
    } catch {
      throw new UnauthorizedException('Sesión inválida o expirada');
    }
  }
}
