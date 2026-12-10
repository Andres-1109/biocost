import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  NotEquals,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate } from '../../../common/utils/dates.js';
import {
  ListCatalogQuery,
  NombreDto,
  OptionalNombreDto,
  SearchCatalogQuery,
} from '../../catalogs/dto/catalog.dto.js';
import {
  CategoriaInsumo,
  UNIDADES_MEDIDA,
  type UnidadMedida,
} from '../entities/insumo.entity.js';

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDate implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidIsoDate(value);
  }
  defaultMessage() {
    return 'La fecha debe tener el formato AAAA-MM-DD y ser válida';
  }
}

// Quantities carry at most 3 decimals (grams on kg, ml on litres).
const QTY = { maxDecimalPlaces: 3, allowNaN: false, allowInfinity: false };
const MAX_QTY = 99_999_999_999;

export class CreateInsumoDto extends NombreDto {
  @IsEnum(CategoriaInsumo, {
    message: 'La categoría debe ser ALIMENTO o QUIMICO',
  })
  categoriaPadre: CategoriaInsumo;

  @IsIn(UNIDADES_MEDIDA, {
    message: `La unidad debe ser una de: ${UNIDADES_MEDIDA.join(', ')}`,
  })
  unidadMedidaDefault: UnidadMedida;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(QTY, { message: 'El umbral admite hasta 3 decimales' })
  @Min(0)
  @Max(MAX_QTY)
  umbralAlerta?: number | null;
}

export class UpdateInsumoDto extends OptionalNombreDto {
  @IsOptional()
  @IsEnum(CategoriaInsumo, {
    message: 'La categoría debe ser ALIMENTO o QUIMICO',
  })
  categoriaPadre?: CategoriaInsumo;

  @IsOptional()
  @IsIn(UNIDADES_MEDIDA, {
    message: `La unidad debe ser una de: ${UNIDADES_MEDIDA.join(', ')}`,
  })
  unidadMedidaDefault?: UnidadMedida;

  /** null removes the low-stock alert. */
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(QTY, { message: 'El umbral admite hasta 3 decimales' })
  @Min(0)
  @Max(MAX_QTY)
  umbralAlerta?: number | null;
}

export class ListInsumosQuery extends ListCatalogQuery {
  @IsOptional()
  @IsEnum(CategoriaInsumo)
  categoriaPadre?: CategoriaInsumo;
}

export class SearchInsumosQuery extends SearchCatalogQuery {
  @IsOptional()
  @IsEnum(CategoriaInsumo)
  categoriaPadre?: CategoriaInsumo;
}

export class InventoryLevelsQuery {
  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === 'true' || value === true,
  )
  @IsBoolean()
  soloBajoStock?: boolean;

  @IsOptional()
  @Transform(
    ({ value }: { value: unknown }) => value === 'true' || value === true,
  )
  @IsBoolean()
  includeInactive?: boolean;
}

/** HU-22: FIFO consumption for a cycle. No money field: cost is derived. */
export class CreateConsumoDto {
  @IsUUID()
  insumoId: string;

  @IsNumber(QTY, { message: 'La cantidad admite hasta 3 decimales' })
  @Min(0.001, { message: 'La cantidad debe ser mayor que cero' })
  @Max(MAX_QTY)
  cantidad: number;

  /** Defaults to today (business time zone). */
  @IsOptional()
  @Validate(IsoCalendarDate)
  fecha?: string;

  /**
   * Idempotency key (HU-30): a resend with the same key returns the
   * consumption already recorded instead of drawing the stock again.
   */
  @IsOptional()
  @IsUUID()
  offlineUuid?: string;
}

/** HU-21: manual correction; never touches money. */
export class CreateAjusteDto {
  @IsNumber(QTY, { message: 'La cantidad admite hasta 3 decimales' })
  @NotEquals(0, { message: 'La cantidad del ajuste no puede ser cero' })
  @Min(-MAX_QTY)
  @Max(MAX_QTY)
  cantidad: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El motivo del ajuste es obligatorio' })
  @MaxLength(255)
  motivo: string;

  @IsOptional()
  @Validate(IsoCalendarDate)
  fecha?: string;
}
