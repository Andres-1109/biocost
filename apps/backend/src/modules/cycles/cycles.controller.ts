import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import { MembershipRole } from '../memberships/entities/membership.entity.js';
import { CyclesService } from './cycles.service.js';
import {
  CloseCycleDto,
  CreateCycleDto,
  ListCyclesQuery,
} from './dto/cycle.dto.js';

@Controller('cycles')
export class CyclesController {
  constructor(private readonly cycles: CyclesService) {}

  @Get()
  list(
    @CurrentMembership() membership: ActiveMembership,
    @Query() query: ListCyclesQuery,
  ) {
    return this.cycles.list(membership.companyId, query);
  }

  @Get(':id')
  get(
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cycles.get(membership.companyId, id);
  }

  /** Admins and operators can start a cycle; only admins can close one. */
  @Post()
  create(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Body() dto: CreateCycleDto,
  ) {
    return this.cycles.create({ ...membership, userId: user.userId }, dto);
  }

  @Patch(':id/close')
  @Roles(MembershipRole.ADMIN)
  close(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloseCycleDto,
  ) {
    return this.cycles.close({ ...membership, userId: user.userId }, id, dto);
  }
}
