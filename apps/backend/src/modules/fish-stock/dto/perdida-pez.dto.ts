import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isValidIsoDate } from '../../../common/utils/dates.js';

@ValidatorConstraint({ name: 'isoCalendarDate', async: false })
class IsoCalendarDate implements ValidatorConstraintInterface {
  validate(value: unknown) {
    return typeof value === 'string' && isValidIsoDate(value);
  }
  defaultMessage() {
    return 'La fecha debe tener el formato AAAA-MM-DD y ser válida';
  }
}

export class CreatePerdidaPezDto {
  @IsUUID()
  especieId: string;

  @IsInt({ message: 'La cantidad de peces debe ser un número entero' })
  @Min(1, { message: 'La cantidad debe ser al menos 1' })
  @Max(100_000_000)
  cantidad: number;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'El motivo es obligatorio' })
  @MaxLength(255)
  motivo: string;

  /** Defaults to today (business time zone). */
  @IsOptional()
  @Validate(IsoCalendarDate)
  fecha?: string;
}
