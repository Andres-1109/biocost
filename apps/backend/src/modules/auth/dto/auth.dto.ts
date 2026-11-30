import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { normalizeEmail } from '../../../common/utils/email.js';
import { PASSWORD_RULE, PASSWORD_RULE_MESSAGE } from '../password.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const toEmail = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? normalizeEmail(value) : value;

export class RegisterDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(120)
  name: string;

  @Transform(toEmail)
  @IsEmail({}, { message: 'El correo no es válido' })
  @MaxLength(254)
  email: string;

  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre de la empresa es obligatorio' })
  @MaxLength(150)
  companyName: string;
}

export class LoginDto {
  @Transform(toEmail)
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  @MaxLength(72)
  password: string;
}

export class SelectMembershipDto {
  @IsUUID()
  membershipId: string;
}

export class ForgotPasswordDto {
  @Transform(toEmail)
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;
}

export class ResetPasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  token: string;

  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  password: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'La contraseña actual es obligatoria' })
  @MaxLength(72)
  currentPassword: string;

  @IsString()
  @Matches(PASSWORD_RULE, { message: PASSWORD_RULE_MESSAGE })
  newPassword: string;
}
