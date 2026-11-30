/**
 * Display form of a catalog name: trimmed, inner whitespace collapsed, case
 * and accents preserved ("  Mojarra   Roja " → "Mojarra Roja").
 */
export function cleanName(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Comparison key used to deduplicate catalog entries: lower case, accents
 * removed, punctuation treated as spaces, whitespace collapsed. "Concentrado
 * 40%  Proteína" and "concentrado 40 proteina" share the same key.
 */
export function normalizeName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
