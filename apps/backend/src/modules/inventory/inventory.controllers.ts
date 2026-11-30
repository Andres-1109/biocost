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
  CreateAjusteDto,
  CreateConsumoDto,
  CreateInsumoDto,
  InventoryLevelsQuery,
  ListInsumosQuery,
  SearchInsumosQuery,
  UpdateInsumoDto,
} from './dto/inventory.dto.js';
import { InsumosService, thresholdToColumn } from './insumos.service.js';
import { InventoryService } from './inventory.service.js';

const actor = (user: CurrentUserData, membership: ActiveMembership) => ({
  ...membership,
  userId: user.userId,
});

/**
 * Insumo catalog plus its stock operations. Read/search/create for every
 * member (inline creation from the Stage 7 purchase form); edit, (de)activate,
 * manual adjustment and price history are admin-only.
 */
@Controller('insumos')
export class InsumosController {
  constructor(
    private readonly insumos: InsumosService,
    private readonly inventory: InventoryService,
  ) {}

  @Get()
  list(@CurrentMembership() m: ActiveMembership, @Query() q: ListInsumosQuery) {
    return this.insumos.list(m.companyId, {
      includeInactive: q.includeInactive,
      where: q.categoriaPadre ? { categoriaPadre: q.categoriaPadre } : {},
    });
  }

  @Get('search')
  search(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: SearchInsumosQuery,
  ) {
    return this.insumos.search(
      m.companyId,
      q.q ?? '',
      q.categoriaPadre ? { categoriaPadre: q.categoriaPadre } : {},
    );
  }

  @Get(':id')
  get(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.insumos.get(m.companyId, id);
  }

  @Get(':id/movimientos')
  movements(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventory.movements(m.companyId, id);
  }

  /** HU-19: "ayer pagué $60.000/kg, hoy $50.000/kg". */
  @Get(':id/price-history')
  @Roles(MembershipRole.ADMIN)
  priceHistory(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.inventory.priceHistory(m.companyId, id);
  }

  @Post()
  create(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Body() dto: CreateInsumoDto,
  ) {
    return this.insumos.create(actor(u, m), {
      ...dto,
      umbralAlerta: thresholdToColumn(dto.umbralAlerta) ?? null,
    });
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInsumoDto,
  ) {
    return this.insumos.update(actor(u, m), id, {
      ...dto,
      umbralAlerta: thresholdToColumn(dto.umbralAlerta),
    });
  }

  @Patch(':id/deactivate')
  @Roles(MembershipRole.ADMIN)
  deactivate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.insumos.setActive(actor(u, m), id, false);
  }

  @Patch(':id/activate')
  @Roles(MembershipRole.ADMIN)
  activate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.insumos.setActive(actor(u, m), id, true);
  }

  /** HU-21: manual stock correction, motivo required. */
  @Post(':id/adjust')
  @Roles(MembershipRole.ADMIN)
  adjust(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateAjusteDto,
  ) {
    return this.inventory.adjust(actor(u, m), id, dto);
  }
}

@Controller()
export class InventoryController {
  constructor(private readonly inventory: InventoryService) {}

  /** Stock per insumo with the low-stock flag (HU-23). */
  @Get('inventario')
  levels(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: InventoryLevelsQuery,
  ) {
    return this.inventory.levels(m.companyId, q);
  }

  /** HU-22: FIFO-costed consumption, for admins and operators. */
  @Post('cycles/:cycleId/consumo-insumo')
  consume(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
    @Body() dto: CreateConsumoDto,
  ) {
    return this.inventory.consume(actor(u, m), cycleId, dto);
  }

  @Get('cycles/:cycleId/consumo-insumo')
  consumptions(
    @CurrentMembership() m: ActiveMembership,
    @Param('cycleId', ParseUUIDPipe) cycleId: string,
  ) {
    return this.inventory.consumptionsForCycle(m.companyId, cycleId);
  }
}
