import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import { AuditLogService } from '../audit-log/audit-log.service.js';
import { AuditAction } from '../audit-log/entities/audit-log.entity.js';
import { hashPassword } from '../auth/password.js';
import { TokenService } from '../auth/token.service.js';
import { User } from '../users/entities/user.entity.js';
import { CreateOperatorDto } from './dto/membership.dto.js';
import { Membership, MembershipRole } from './entities/membership.entity.js';

export interface MembershipView {
  id: string;
  userId: string;
  name: string;
  email: string;
  role: MembershipRole;
  puedeVerDashboard: boolean;
  isActive: boolean;
  createdAt: Date;
}

const ENTITY = 'Membership';

function toView(m: Membership): MembershipView {
  return {
    id: m.id,
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
    puedeVerDashboard: m.role === MembershipRole.ADMIN || m.puedeVerDashboard,
    isActive: m.isActive,
    createdAt: m.createdAt,
  };
}

const snapshot = (m: Membership) => ({
  userId: m.userId,
  companyId: m.companyId,
  role: m.role,
  puedeVerDashboard: m.puedeVerDashboard,
  isActive: m.isActive,
});

/**
 * Admin management of a company's members (HU-06/07/08). Every lookup is
 * filtered by the caller's companyId, so another company's membership id
 * simply isn't found (404) instead of being modifiable.
 */
@Injectable()
export class MembershipsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tokens: TokenService,
    private readonly audit: AuditLogService,
    @InjectRepository(Membership)
    private readonly memberships: Repository<Membership>,
  ) {}

  async list(companyId: string): Promise<MembershipView[]> {
    const rows = await this.memberships.find({
      where: { companyId },
      relations: { user: true },
      order: { isActive: 'DESC', role: 'ASC', createdAt: 'ASC' },
    });
    return rows.map(toView);
  }

  /**
   * HU-06: existing user -> only a new membership; unknown email -> user +
   * membership. A previously deactivated operator is reactivated.
   */
  async createOperator(
    actor: ActiveMembership & { userId: string },
    dto: CreateOperatorDto,
  ): Promise<MembershipView> {
    const passwordHash = dto.password ? await hashPassword(dto.password) : null;

    return this.dataSource.transaction(async (manager) => {
      const users = manager.getRepository(User);
      const memberships = manager.getRepository(Membership);

      let user = await users.findOneBy({ email: dto.email });
      if (!user) {
        if (!dto.name || !passwordHash) {
          throw new BadRequestException(
            'Para un usuario nuevo indica nombre y contraseña inicial',
          );
        }
        user = await users.save({
          name: dto.name,
          email: dto.email,
          passwordHash,
        });
      }

      const existing = await memberships.findOne({
        where: { userId: user.id, companyId: actor.companyId },
        relations: { user: true },
      });

      if (existing?.isActive) {
        throw new ConflictException('Este usuario ya pertenece a la empresa');
      }

      if (existing) {
        const before = snapshot(existing);
        existing.isActive = true;
        existing.role = MembershipRole.OPERADOR;
        existing.puedeVerDashboard = false;
        await memberships.save(existing);
        await this.log(manager, actor, AuditAction.UPDATE, existing, before);
        return toView(existing);
      }

      const created = await memberships.save({
        userId: user.id,
        companyId: actor.companyId,
        role: MembershipRole.OPERADOR,
        puedeVerDashboard: false,
        isActive: true,
      });
      created.user = user;
      await this.log(manager, actor, AuditAction.CREATE, created, null);
      return toView(created);
    });
  }

  /**
   * HU-07: soft delete only. The user's historical records are untouched and
   * their sessions in this company are revoked immediately.
   */
  async deactivate(
    actor: ActiveMembership & { userId: string },
    membershipId: string,
  ): Promise<MembershipView> {
    if (membershipId === actor.membershipId) {
      throw new BadRequestException('No puedes desactivar tu propio acceso');
    }

    return this.dataSource.transaction(async (manager) => {
      const membership = await this.findInCompany(
        manager,
        actor.companyId,
        membershipId,
      );
      if (!membership.isActive) return toView(membership);

      const before = snapshot(membership);
      membership.isActive = false;
      await manager.getRepository(Membership).save(membership);
      await this.tokens.revokeMembershipSessions(membership.id, manager);
      await this.log(manager, actor, AuditAction.DELETE, membership, before);
      return toView(membership);
    });
  }

  /** HU-08: explicit value (idempotent) rather than a blind toggle. */
  async setDashboardAccess(
    actor: ActiveMembership & { userId: string },
    membershipId: string,
    puedeVerDashboard: boolean,
  ): Promise<MembershipView> {
    return this.dataSource.transaction(async (manager) => {
      const membership = await this.findInCompany(
        manager,
        actor.companyId,
        membershipId,
      );
      if (membership.role !== MembershipRole.OPERADOR) {
        throw new BadRequestException(
          'Los administradores siempre ven el dashboard',
        );
      }
      if (membership.puedeVerDashboard === puedeVerDashboard) {
        return toView(membership);
      }

      const before = snapshot(membership);
      membership.puedeVerDashboard = puedeVerDashboard;
      await manager.getRepository(Membership).save(membership);
      await this.log(manager, actor, AuditAction.UPDATE, membership, before);
      return toView(membership);
    });
  }

  /** HU-03: admin ends a member's open sessions in this company. */
  async revokeSessions(
    actor: ActiveMembership,
    membershipId: string,
  ): Promise<{ revokedSessions: number }> {
    const membership = await this.findInCompany(
      this.memberships.manager,
      actor.companyId,
      membershipId,
    );
    return {
      revokedSessions: await this.tokens.revokeMembershipSessions(
        membership.id,
      ),
    };
  }

  private async findInCompany(
    manager: EntityManager,
    companyId: string,
    membershipId: string,
  ): Promise<Membership> {
    const membership = await manager.getRepository(Membership).findOne({
      where: { id: membershipId, companyId },
      relations: { user: true },
    });
    if (!membership) throw new NotFoundException('Miembro no encontrado');
    return membership;
  }

  private log(
    manager: EntityManager,
    actor: { userId: string },
    action: AuditAction,
    membership: Membership,
    previousValue: object | null,
  ) {
    return this.audit.log(
      {
        userId: actor.userId,
        companyId: membership.companyId,
        action,
        entityName: ENTITY,
        entityId: membership.id,
        previousValue,
        newValue: snapshot(membership),
      },
      manager,
    );
  }
}
