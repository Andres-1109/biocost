import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
} from '../../common/decorators/auth.decorators.js';
import { CreatePerdidaPezDto } from './dto/perdida-pez.dto.js';
import { FishStockService } from './fish-stock.service.js';

/** Fish stock is field data: admins and operators read and record losses. */
@Controller('cycles/:cycleId')
export class FishStockController {
  constructor(private readonly fishStock: FishStockService) {}

  @Get('peces')
  stock(
    @CurrentMembership() m: ActiveMembership,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.fishStock.forCycle(m.companyId, cycleId);
  }

  @Get('perdidas-peces')
  losses(
    @CurrentMembership() m: ActiveMembership,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.fishStock.lossesForCycle(m.companyId, cycleId);
  }

  @Post('perdida-pez')
  recordLoss(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
    @Body() dto: CreatePerdidaPezDto,
  ) {
    return this.fishStock.recordLoss({ ...m, userId: u.userId }, cycleId, dto);
  }
}
