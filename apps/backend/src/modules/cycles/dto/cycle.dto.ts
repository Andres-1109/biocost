import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate } from '../../../common/utils/dates.js';
import { CycleStatus } from '../entities/cycle.entity.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDate implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidIsoDate(value);
  }
  defaultMessage() {
    return 'La fecha debe tener el formato AAAA-MM-DD y ser válida';
  }
}

export class CreateCycleDto {
  @IsUUID()
  farmId: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre del ciclo es obligatorio' })
  @MaxLength(120)
  name: string;

  @Validate(IsoCalendarDate)
  fechaSiembra: string;
}

export class CloseCycleDto {
  /** Harvest date; defaults to today (business time zone) when omitted. */
  @IsOptional()
  @Validate(IsoCalendarDate)
  fechaCosecha?: string;
}

export const CYCLE_SORT_FIELDS = [
  'name',
  'farm',
  'fechaSiembra',
  'fechaCosecha',
  'status',
  'utilidadNeta',
] as const;
export type CycleSortField = (typeof CYCLE_SORT_FIELDS)[number];

export class ListCyclesQuery {
  @IsOptional()
  @IsUUID()
  farmId?: string;

  @IsOptional()
  @IsEnum(CycleStatus)
  status?: CycleStatus;

  /** Cycles planted on or after this date. */
  @IsOptional()
  @Validate(IsoCalendarDate)
  from?: string;

  /** Cycles planted on or before this date. */
  @IsOptional()
  @Validate(IsoCalendarDate)
  to?: string;

  @IsOptional()
  @IsIn(CYCLE_SORT_FIELDS)
  sortBy?: CycleSortField;

  @IsOptional()
  @IsIn(['asc', 'desc'])
  order?: 'asc' | 'desc';
}
