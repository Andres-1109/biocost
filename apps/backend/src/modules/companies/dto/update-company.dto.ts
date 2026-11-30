import { Transform } from 'class-transformer';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

// Trims; empty string means "clear this field" for the nullable ones.
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

/**
 * Partial update: an omitted field is left unchanged. For nit/address/phone/
 * logoUrl, `null` (or an empty string) clears the value.
 */
export class UpdateCompanyDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la empresa es obligatorio' })
  @MaxLength(150)
  name?: string;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(/^[0-9][0-9.-]{3,18}[0-9]$/, {
    message: 'El NIT solo admite números, puntos y guion (5 a 20 caracteres)',
  })
  nit?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  address?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @Matches(/^[0-9+()\-\s]{6,30}$/, {
    message: 'El teléfono solo admite números, espacios, +, ( ) y guion',
  })
  phone?: string | null;

  /** Storage key returned by POST /files/presign (not a URL). */
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(255)
  logoUrl?: string | null;
}
