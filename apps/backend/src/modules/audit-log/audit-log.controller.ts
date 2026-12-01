import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import { MembershipRole } from '../memberships/entities/membership.entity.js';
import { AuditLogService } from './audit-log.service.js';
import { AuditLogQuery } from './dto/audit-log-query.dto.js';

/** HU-32: the company's audit trail, for admins only. */
@Controller('audit-log')
export class AuditLogController {
  constructor(private readonly audit: AuditLogService) {}

  @Get()
  @Roles(MembershipRole.ADMIN)
  list(@CurrentMembership() m: ActiveMembership, @Query() q: AuditLogQuery) {
    if (q.from && q.to && q.from > q.to) {
      throw new BadRequestException('La fecha inicial es posterior a la final');
    }
    return this.audit.query(m.companyId, q);
  }
}
