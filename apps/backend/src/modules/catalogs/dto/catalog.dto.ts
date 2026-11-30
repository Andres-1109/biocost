import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CategoriaServicio } from '../entities/tipo-servicio.entity.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const trimOrNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};
const toBool = ({ value }: { value: unknown }) =>
  value === 'true' || value === true;

export class NombreDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(150)
  nombre: string;
}

export class OptionalNombreDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(150)
  nombre?: string;
}

export class ListCatalogQuery {
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  includeInactive?: boolean;
}

export class SearchCatalogQuery {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  q?: string;
}

// --- Proveedor -------------------------------------------------------------

const PHONE = /^[0-9+()\-\s]{6,30}$/;

export class CreateProveedorDto extends NombreDto {
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  personaContacto?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(PHONE, {
    message: 'El teléfono solo admite números, espacios, +, ( ) y guion',
  })
  telefono?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(255)
  direccion?: string | null;
}

export class UpdateProveedorDto extends OptionalNombreDto {
  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  personaContacto?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @Matches(PHONE, {
    message: 'El teléfono solo admite números, espacios, +, ( ) y guion',
  })
  telefono?: string | null;

  @IsOptional()
  @Transform(trimOrNull)
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(255)
  direccion?: string | null;
}

// --- TipoServicio ----------------------------------------------------------

export class CreateTipoServicioDto extends NombreDto {
  @IsEnum(CategoriaServicio, {
    message: 'La categoría debe ser MANO_DE_OBRA o MANTENIMIENTO',
  })
  categoriaPadre: CategoriaServicio;
}

export class UpdateTipoServicioDto extends OptionalNombreDto {
  @IsOptional()
  @IsEnum(CategoriaServicio, {
    message: 'La categoría debe ser MANO_DE_OBRA o MANTENIMIENTO',
  })
  categoriaPadre?: CategoriaServicio;
}

export class ListTipoServicioQuery extends ListCatalogQuery {
  @IsOptional()
  @IsEnum(CategoriaServicio)
  categoriaPadre?: CategoriaServicio;
}

export class SearchTipoServicioQuery extends SearchCatalogQuery {
  @IsOptional()
  @IsEnum(CategoriaServicio)
  categoriaPadre?: CategoriaServicio;
}
