import bcrypt from 'bcrypt';

const BCRYPT_ROUNDS = 12;

// Compared against when the email doesn't exist, so a login for an unknown
// email takes as long as one with a wrong password (no user enumeration).
const DUMMY_HASH = bcrypt.hashSync('biocost-timing-equalizer', BCRYPT_ROUNDS);

export const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,72}$/;
export const PASSWORD_RULE_MESSAGE =
  'La contraseña debe tener entre 8 y 72 caracteres e incluir letras y números';

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export function verifyPassword(
  plain: string,
  hash: string | null | undefined,
): Promise<boolean> {
  return bcrypt.compare(plain, hash ?? DUMMY_HASH);
}
