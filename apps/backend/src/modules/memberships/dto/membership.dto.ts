import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeEmail } from '../../../common/utils/email.js';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../../auth/password.js';

export class CreateOperatorDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeEmail(value) : value,
  )
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(254)
  email: string;

  /** Required only when the email doesn't belong to an existing user. */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  /**
   * Initial password the admin hands to a NEW user. Ignored for an existing
   * user, whose password is never overwritten.
   */
  @IsOptional()
  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password?: string;
}

export class DashboardAccessDto {
  @IsBoolean()
  puedeVerDashboard: boolean;
}
