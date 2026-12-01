import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
  Roles,
} from '../../common/decorators/auth.decorators.js';
import {
  EspeciesService,
  TiposServicioService,
} from '../catalogs/catalogs.services.js';
import { MembershipRole } from '../memberships/entities/membership.entity.js';
import {
  CreateTransactionDto,
  ListTransactionsQuery,
  UpdateTransactionDto,
} from './dto/transaction.dto.js';
import { TransactionsService } from './transactions.service.js';

const actor = (user: CurrentUserData, membership: ActiveMembership) => ({
  ...membership,
  userId: user.userId,
});

/**
 * Everyone registers transactions; only admins edit or delete them, never
 * operators — not even their own (INSTRUCTIONS.md 4.2).
 */
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Get()
  list(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Query() query: ListTransactionsQuery,
  ) {
    return this.transactions.list(actor(u, m), query);
  }

  @Get(':id')
  get(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.transactions.get(actor(u, m), id);
  }

  /**
   * Also the offline-sync endpoint (HU-29/30): the PWA queue sends
   * `X-Offline-Sync: true` plus the `offlineUuid` idempotency key. A replay
   * of an already-processed UUID answers 200 with the existing record
   * instead of 201.
   */
  @Post()
  async create(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Body() dto: CreateTransactionDto,
    @Headers('x-offline-sync') offlineSync: string | undefined,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { transaction, replayed } = await this.transactions.create(
      actor(u, m),
      dto,
      { fromOfflineQueue: offlineSync === 'true' },
    );
    if (replayed) res.status(HttpStatus.OK);
    return transaction;
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTransactionDto,
  ) {
    return this.transactions.update(actor(u, m), id, dto);
  }

  @Delete(':id')
  @Roles(MembershipRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.transactions.remove(actor(u, m), id);
  }
}

/**
 * Price history built from transactions (HU-34, HU-38). The insumo history
 * (from purchase lots) lives with the inventory module.
 */
@Controller()
export class PriceHistoryController {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly especies: EspeciesService,
    private readonly tipos: TiposServicioService,
  ) {}

  @Get('especies/:id/price-history')
  @Roles(MembershipRole.ADMIN)
  async especie(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.especies.get(m.companyId, id);
    return this.transactions.especiePriceHistory(m.companyId, id);
  }

  @Get('tipos-servicio/:id/price-history')
  @Roles(MembershipRole.ADMIN)
  async tipoServicio(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.tipos.get(m.companyId, id);
    return this.transactions.tipoServicioPriceHistory(m.companyId, id);
  }
}
