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
import {
  CreateFarmDto,
  ListFarmsQuery,
  UpdateFarmDto,
} from './dto/farm.dto.js';
import { FarmsService } from './farms.service.js';

/** Everyone in the company can read farms; only admins change them. */
@Controller('farms')
export class FarmsController {
  constructor(private readonly farms: FarmsService) {}

  @Get()
  list(
    @CurrentMembership() membership: ActiveMembership,
    @Query() query: ListFarmsQuery,
  ) {
    return this.farms.list(membership.companyId, query.includeInactive);
  }

  @Get(':id')
  get(
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.farms.get(membership.companyId, id);
  }

  @Post()
  @Roles(MembershipRole.ADMIN)
  create(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Body() dto: CreateFarmDto,
  ) {
    return this.farms.create({ ...membership, userId: user.userId }, dto);
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFarmDto,
  ) {
    return this.farms.update({ ...membership, userId: user.userId }, id, dto);
  }

  @Patch(':id/deactivate')
  @Roles(MembershipRole.ADMIN)
  deactivate(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.farms.deactivate({ ...membership, userId: user.userId }, id);
  }
}
