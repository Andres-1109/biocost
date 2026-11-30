import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import { CreateOperatorDto, DashboardAccessDto } from './dto/membership.dto.js';
import { MembershipRole } from './entities/membership.entity.js';
import { MembershipsService } from './memberships.service.js';

@Controller('memberships')
@Roles(MembershipRole.ADMIN)
export class MembershipsController {
  constructor(private readonly memberships: MembershipsService) {}

  @Get()
  list(@CurrentMembership() membership: ActiveMembership) {
    return this.memberships.list(membership.companyId);
  }

  @Post()
  create(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Body() dto: CreateOperatorDto,
  ) {
    return this.memberships.createOperator(
      { ...membership, userId: user.userId },
      dto,
    );
  }

  @Patch(':id/deactivate')
  deactivate(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.memberships.deactivate(
      { ...membership, userId: user.userId },
      id,
    );
  }

  @Patch(':id/dashboard-access')
  setDashboardAccess(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DashboardAccessDto,
  ) {
    return this.memberships.setDashboardAccess(
      { ...membership, userId: user.userId },
      id,
      dto.puedeVerDashboard,
    );
  }

  @Post(':id/revoke-sessions')
  @HttpCode(HttpStatus.OK)
  revokeSessions(
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.memberships.revokeSessions(membership, id);
  }
}
