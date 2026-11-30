import { createHash, randomBytes } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, IsNull, MoreThan, Repository } from 'typeorm';
import type { CurrentUserData } from '../../common/decorators/auth.decorators.js';
import { Company } from '../companies/entities/company.entity.js';
import { EmailService } from '../email/email.service.js';
import {
  Membership,
  MembershipRole,
} from '../memberships/entities/membership.entity.js';
import { User } from '../users/entities/user.entity.js';
import {
  ChangePasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
} from './dto/auth.dto.js';
import { PasswordResetToken } from './entities/password-reset-token.entity.js';
import { hashPassword, verifyPassword } from './password.js';
import { RateLimitService } from './rate-limit.service.js';
import { IssuedSession, TokenService } from './token.service.js';

export const RESET_TOKEN_TTL_MINUTES = 30;

export interface MembershipSummary {
  membershipId: string;
  companyId: string;
  companyName: string;
  role: MembershipRole;
  puedeVerDashboard: boolean;
}

export interface SessionResult {
  session: IssuedSession;
  user: { id: string; name: string; email: string };
  membership: MembershipSummary;
}

export type LoginResult =
  | ({ requiresMembershipSelection: false } & SessionResult)
  | {
      requiresMembershipSelection: true;
      selectionToken: string;
      memberships: MembershipSummary[];
    };

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');

export function toMembershipSummary(m: Membership): MembershipSummary {
  return {
    membershipId: m.id,
    companyId: m.companyId,
    companyName: m.company.name,
    role: m.role,
    // Admins always see the dashboard; the flag only gates operators.
    puedeVerDashboard: m.role === MembershipRole.ADMIN || m.puedeVerDashboard,
  };
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly tokens: TokenService,
    private readonly rateLimit: RateLimitService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Membership)
    private readonly memberships: Repository<Membership>,
  ) {}

  /** HU-01: User + Company + ADMIN Membership in one transaction. */
  async register(dto: RegisterDto): Promise<SessionResult> {
    const passwordHash = await hashPassword(dto.password);

    return this.dataSource.transaction(async (manager) => {
      const exists = await manager
        .getRepository(User)
        .exists({ where: { email: dto.email }, withDeleted: true });
      if (exists) {
        throw new ConflictException(
          'Ya existe una cuenta con este correo. Inicia sesión.',
        );
      }

      const user = await manager
        .getRepository(User)
        .save({ name: dto.name, email: dto.email, passwordHash });
      const company = await manager
        .getRepository(Company)
        .save({ name: dto.companyName });
      const membership = await manager.getRepository(Membership).save({
        userId: user.id,
        companyId: company.id,
        role: MembershipRole.ADMIN,
        puedeVerDashboard: true,
        isActive: true,
      });
      membership.company = company;

      return {
        session: await this.tokens.issueSession(membership, manager),
        user: { id: user.id, name: user.name, email: user.email },
        membership: toMembershipSummary(membership),
      };
    });
  }

  /** HU-02, with the 5-failures/15-minutes block. */
  async login(dto: LoginDto): Promise<LoginResult> {
    await this.rateLimit.assertLoginAllowed(dto.email);

    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email: dto.email })
      .getOne();
    const valid = await verifyPassword(dto.password, user?.passwordHash);

    if (!user || !valid) {
      await this.rateLimit.recordLogin(dto.email, false);
      throw new UnauthorizedException('Correo o contraseña incorrectos');
    }
    await this.rateLimit.recordLogin(dto.email, true);

    const active = await this.activeMemberships(user.id);
    if (active.length === 0) {
      throw new ForbiddenException(
        'Tu usuario no tiene acceso activo a ninguna empresa',
      );
    }

    if (active.length === 1) {
      return {
        requiresMembershipSelection: false,
        ...(await this.startSession(user, active[0])),
      };
    }

    return {
      requiresMembershipSelection: true,
      selectionToken: await this.tokens.signSelectionToken(user.id),
      memberships: active.map(toMembershipSummary),
    };
  }

  /**
   * Issues a token pair scoped to one of the user's active memberships. Used
   * right after a multi-membership login and to switch company mid-session;
   * the previous company's tokens stay valid until they expire.
   */
  async selectMembership(
    userId: string,
    membershipId: string,
  ): Promise<SessionResult> {
    const membership = await this.memberships.findOne({
      where: { id: membershipId, userId, isActive: true },
      relations: { company: true, user: true },
    });
    if (!membership?.company) {
      throw new NotFoundException('No tienes acceso a esa empresa');
    }
    return this.startSession(membership.user, membership);
  }

  /** HU-03: rotation that keeps the same membership scope. */
  async refresh(rawToken: string | undefined): Promise<SessionResult> {
    if (!rawToken) throw new UnauthorizedException('No has iniciado sesión');

    return this.dataSource.transaction(async (manager) => {
      const { session, membership } = await this.tokens.rotate(
        rawToken,
        manager,
      );
      return {
        session,
        user: {
          id: membership.user.id,
          name: membership.user.name,
          email: membership.user.email,
        },
        membership: toMembershipSummary(membership),
      };
    });
  }

  async logout(rawToken: string | undefined): Promise<void> {
    const sessionId = rawToken ? await this.tokens.sessionIdOf(rawToken) : null;
    if (sessionId) await this.tokens.revokeSession(sessionId);
  }

  /** Current user, active membership, and every company they can switch to. */
  async me(userId: string, membershipId: string) {
    const user = await this.users.findOneByOrFail({ id: userId });
    const active = await this.activeMemberships(userId);
    const current = active.find((m) => m.id === membershipId);
    if (!current) {
      throw new UnauthorizedException(
        'Tu acceso a esta empresa fue desactivado',
      );
    }
    return {
      user: { id: user.id, name: user.name, email: user.email },
      membership: toMembershipSummary(current),
      memberships: active.map(toMembershipSummary),
    };
  }

  /**
   * HU-04 request. Always answers the same way whether or not the email
   * exists (no enumeration); the rate limit applies to any email.
   */
  async forgotPassword(email: string): Promise<void> {
    await this.rateLimit.consumePasswordResetRequest(email);

    const user = await this.users.findOneBy({ email });
    if (!user) return;

    const token = randomBytes(32).toString('base64url');
    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(PasswordResetToken);
      // Only the newest link works.
      await repository.update(
        { userId: user.id, usedAt: IsNull() },
        { usedAt: new Date() },
      );
      await repository.insert({
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MINUTES * 60_000),
        usedAt: null,
      });
    });

    const resetUrl = `${this.config.get<string>('FRONTEND_URL')}/reset-password?token=${token}`;
    try {
      await this.email.sendPasswordResetEmail(user.email, {
        name: user.name,
        resetUrl,
        expiresInMinutes: RESET_TOKEN_TTL_MINUTES,
      });
    } catch (error) {
      // Surfacing this would reveal that the account exists.
      this.logger.error(
        `Password reset email failed for user ${user.id}: ${String(error)}`,
      );
    }
  }

  /** HU-04 completion: one-time token, then every session is revoked. */
  async resetPassword(dto: ResetPasswordDto): Promise<void> {
    const passwordHash = await hashPassword(dto.password);

    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(PasswordResetToken);
      const resetToken = await repository.findOne({
        where: {
          tokenHash: sha256(dto.token),
          usedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
        lock: { mode: 'pessimistic_write' },
      });
      if (!resetToken) {
        throw new BadRequestException(
          'El enlace no es válido o ya expiró. Solicita uno nuevo.',
        );
      }

      await repository.update(resetToken.id, { usedAt: new Date() });
      await manager
        .getRepository(User)
        .update(resetToken.userId, { passwordHash });
      await this.tokens.revokeUserSessions(
        resetToken.userId,
        undefined,
        manager,
      );
    });
  }

  /** HU-05: keeps the current session, revokes all others. */
  async changePassword(
    current: CurrentUserData,
    dto: ChangePasswordDto,
  ): Promise<void> {
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id: current.userId })
      .getOneOrFail();

    if (!(await verifyPassword(dto.currentPassword, user.passwordHash))) {
      throw new BadRequestException('La contraseña actual no es correcta');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException(
        'La nueva contraseña debe ser diferente a la actual',
      );
    }

    const passwordHash = await hashPassword(dto.newPassword);
    await this.dataSource.transaction(async (manager) => {
      await manager.getRepository(User).update(user.id, { passwordHash });
      await this.tokens.revokeUserSessions(user.id, current.sessionId, manager);
    });
  }

  private activeMemberships(userId: string): Promise<Membership[]> {
    return this.memberships.find({
      where: { userId, isActive: true },
      relations: { company: true },
      order: { createdAt: 'ASC' },
    });
  }

  private async startSession(
    user: User,
    membership: Membership,
  ): Promise<SessionResult> {
    return {
      session: await this.tokens.issueSession(membership),
      user: { id: user.id, name: user.name, email: user.email },
      membership: toMembershipSummary(membership),
    };
  }
}
