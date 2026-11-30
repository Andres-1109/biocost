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
  EspeciesService,
  PRICE_HISTORY_PENDING,
  ProveedoresService,
  TiposServicioService,
} from './catalogs.services.js';
import {
  CreateProveedorDto,
  CreateTipoServicioDto,
  ListCatalogQuery,
  ListTipoServicioQuery,
  NombreDto,
  OptionalNombreDto,
  SearchCatalogQuery,
  SearchTipoServicioQuery,
  UpdateProveedorDto,
  UpdateTipoServicioDto,
} from './dto/catalog.dto.js';

/*
 * Catalog endpoints. Everyone in the company can read, search, and create
 * (the Stage 7 transaction form creates entries inline, and operators use
 * it); editing and (de)activating are admin-only. Every route declares
 * /search before /:id so "search" is never parsed as an id.
 */

const actor = (user: CurrentUserData, membership: ActiveMembership) => ({
  ...membership,
  userId: user.userId,
});

@Controller('proveedores')
export class ProveedoresController {
  constructor(private readonly service: ProveedoresService) {}

  @Get()
  list(@CurrentMembership() m: ActiveMembership, @Query() q: ListCatalogQuery) {
    return this.service.list(m.companyId, {
      includeInactive: q.includeInactive,
    });
  }

  @Get('search')
  search(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: SearchCatalogQuery,
  ) {
    return this.service.search(m.companyId, q.q ?? '');
  }

  @Get(':id')
  get(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(m.companyId, id);
  }

  @Post()
  create(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Body() dto: CreateProveedorDto,
  ) {
    return this.service.create(actor(u, m), dto);
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProveedorDto,
  ) {
    return this.service.update(actor(u, m), id, dto);
  }

  @Patch(':id/deactivate')
  @Roles(MembershipRole.ADMIN)
  deactivate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, false);
  }

  @Patch(':id/activate')
  @Roles(MembershipRole.ADMIN)
  activate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, true);
  }
}

@Controller('especies')
export class EspeciesController {
  constructor(private readonly service: EspeciesService) {}

  @Get()
  list(@CurrentMembership() m: ActiveMembership, @Query() q: ListCatalogQuery) {
    return this.service.list(m.companyId, {
      includeInactive: q.includeInactive,
    });
  }

  @Get('search')
  search(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: SearchCatalogQuery,
  ) {
    return this.service.search(m.companyId, q.q ?? '');
  }

  @Get(':id')
  get(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.get(m.companyId, id);
  }

  /** HU-34 (alevinos price per fish): needs Transaction, Stage 7. */
  @Get(':id/price-history')
  @Roles(MembershipRole.ADMIN)
  async priceHistory(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.service.get(m.companyId, id);
    return PRICE_HISTORY_PENDING;
  }

  @Post()
  create(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Body() dto: NombreDto,
  ) {
    return this.service.create(actor(u, m), dto);
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: OptionalNombreDto,
  ) {
    return this.service.update(actor(u, m), id, dto);
  }

  @Patch(':id/deactivate')
  @Roles(MembershipRole.ADMIN)
  deactivate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, false);
  }

  @Patch(':id/activate')
  @Roles(MembershipRole.ADMIN)
  activate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, true);
  }
}

@Controller('tipos-servicio')
export class TiposServicioController {
  constructor(private readonly service: TiposServicioService) {}

  @Get()
  list(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: ListTipoServicioQuery,
  ) {
    return this.service.list(m.companyId, {
      includeInactive: q.includeInactive,
      where: q.categoriaPadre ? { categoriaPadre: q.categoriaPadre } : {},
    });
  }

  @Get('search')
  search(
    @CurrentMembership() m: ActiveMembership,
    @Query() q: SearchTipoServicioQuery,
  ) {
    return this.service.search(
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
    return this.service.get(m.companyId, id);
  }

  /** HU-38 (price per unit of work): needs Transaction, Stage 7. */
  @Get(':id/price-history')
  @Roles(MembershipRole.ADMIN)
  async priceHistory(
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.service.get(m.companyId, id);
    return PRICE_HISTORY_PENDING;
  }

  @Post()
  create(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Body() dto: CreateTipoServicioDto,
  ) {
    return this.service.create(actor(u, m), dto);
  }

  @Patch(':id')
  @Roles(MembershipRole.ADMIN)
  update(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTipoServicioDto,
  ) {
    return this.service.update(actor(u, m), id, dto);
  }

  @Patch(':id/deactivate')
  @Roles(MembershipRole.ADMIN)
  deactivate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, false);
  }

  @Patch(':id/activate')
  @Roles(MembershipRole.ADMIN)
  activate(
    @CurrentUser() u: CurrentUserData,
    @CurrentMembership() m: ActiveMembership,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.service.setActive(actor(u, m), id, true);
  }
}
