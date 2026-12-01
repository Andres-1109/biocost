import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate } from '../../../common/utils/dates.js';
import {
  TransactionCategory,
  TransactionType,
} from '../entities/transaction.entity.js';

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDate implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidIsoDate(value);
  }
  defaultMessage() {
    return 'La fecha debe tener el formato AAAA-MM-DD y ser válida';
  }
}

const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

const MONEY = { maxDecimalPlaces: 2, allowNaN: false, allowInfinity: false };
const QTY = { maxDecimalPlaces: 3, allowNaN: false, allowInfinity: false };
const MAX_MONEY = 99_999_999_999_999;
const MAX_QTY = 99_999_999_999;

/**
 * Shared shape. Which of the optional ids/quantities a category needs is
 * enforced by CATEGORY_RULES in the service (one source of truth).
 * `null` means "explicitly none" (used by PATCH to clear a field).
 */
class TransactionFieldsDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  cycleId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  insumoId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  proveedorId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  especieId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID()
  tipoServicioId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsInt({ message: 'La cantidad de peces debe ser un número entero' })
  @Min(1, { message: 'La cantidad de peces debe ser al menos 1' })
  @Max(100_000_000)
  cantidadPeces?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsNumber(QTY, { message: 'La cantidad admite hasta 3 decimales' })
  @Min(0.001, { message: 'La cantidad debe ser mayor que cero' })
  @Max(MAX_QTY)
  cantidad?: number | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(20)
  unidad?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(2000)
  descripcion?: string | null;

  /** Storage key from POST /files/presign (purpose INVOICE), or null. */
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(255)
  facturaUrl?: string | null;
}

export class CreateTransactionDto extends TransactionFieldsDto {
  @IsEnum(TransactionCategory, { message: 'Categoría no válida' })
  categoria: TransactionCategory;

  /** Optional; must match the category's type when sent. */
  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @IsNumber(MONEY, { message: 'El monto admite hasta 2 decimales' })
  @Min(0.01, { message: 'El monto debe ser mayor que cero' })
  @Max(MAX_MONEY)
  monto: number;

  @Validate(IsoCalendarDate)
  fecha: string;

  /** Idempotency key for offline creation (Stage 9). */
  @IsOptional()
  @IsUUID()
  offlineUuid?: string;
}

/** PATCH: omitted = unchanged, null = clear. The category can't change. */
export class UpdateTransactionDto extends TransactionFieldsDto {
  @IsOptional()
  @IsNumber(MONEY, { message: 'El monto admite hasta 2 decimales' })
  @Min(0.01, { message: 'El monto debe ser mayor que cero' })
  @Max(MAX_MONEY)
  monto?: number;

  @IsOptional()
  @Validate(IsoCalendarDate)
  fecha?: string;
}

export class ListTransactionsQuery {
  @IsOptional()
  @Validate(IsoCalendarDate)
  from?: string;

  @IsOptional()
  @Validate(IsoCalendarDate)
  to?: string;

  @IsOptional()
  @IsUUID()
  cycleId?: string;

  @IsOptional()
  @IsEnum(TransactionCategory)
  categoria?: TransactionCategory;

  @IsOptional()
  @IsEnum(TransactionType)
  type?: TransactionType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
