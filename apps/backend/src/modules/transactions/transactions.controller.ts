import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpException,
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
import { OfflineRejectionsService } from './offline-rejections.service.js';
import { TransactionsService } from './transactions.service.js';

const actor = (user: CurrentUserData, membership: ActiveMembership) => ({
  ...membership,
  userId: user.userId,
});

/**
 * Everyone registers transactions; only admins edit or delete them, never
 * operators — not even their own (INSTRUCTIONS.md 4.2).
 */
/** Same rule as the PWA queue: 4xx is final, except auth/timeout/throttle. */
const isDefinitiveRejection = (status: number) =>
  status >= 400 && status < 500 && ![401, 408, 425, 429].includes(status);

@Controller('transactions')
export class TransactionsController {
  constructor(
    private readonly transactions: TransactionsService,
    private readonly rejections: OfflineRejectionsService,
  ) {}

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
    const fromOfflineQueue = offlineSync === 'true';
    try {
      const { transaction, replayed } = await this.transactions.create(
        actor(u, m),
        dto,
        { fromOfflineQueue },
      );
      if (replayed) res.status(HttpStatus.OK);
      return transaction;
    } catch (error) {
      // A definitive refusal of a queued offline transaction (e.g. its cycle
      // closed meanwhile) leaves a server-side trace for the admin. The
      // client still marks it RECHAZADA on the operator's device.
      if (
        fromOfflineQueue &&
        error instanceof HttpException &&
        isDefinitiveRejection(error.getStatus())
      ) {
        await this.rejections.record(
          actor(u, m),
          dto,
          error.message,
          error.getStatus(),
        );
      }
      throw error;
    }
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

/**
 * Offline transactions the server refused at sync time (HU-30): a trace for
 * the admin, never part of any financial figure.
 */
@Controller('offline-rejections')
export class OfflineRejectionsController {
  constructor(private readonly rejections: OfflineRejectionsService) {}

  @Get()
  @Roles(MembershipRole.ADMIN)
  list(@CurrentMembership() m: ActiveMembership) {
    return this.rejections.list(m.companyId);
  }
}
