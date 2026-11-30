import { Body, Controller, Get, Patch } from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import { MembershipRole } from '../memberships/entities/membership.entity.js';
import { CompaniesService } from './companies.service.js';
import { UpdateCompanyDto } from './dto/update-company.dto.js';

@Controller('companies')
export class CompaniesController {
  constructor(private readonly companies: CompaniesService) {}

  @Get('me')
  getMine(@CurrentMembership() membership: ActiveMembership) {
    return this.companies.getMine(membership);
  }

  @Patch('me')
  @Roles(MembershipRole.ADMIN)
  updateMine(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
    @Body() dto: UpdateCompanyDto,
  ) {
    return this.companies.updateMine(
      { ...membership, userId: user.userId },
      dto,
    );
  }
}
