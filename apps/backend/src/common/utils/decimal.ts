/**
 * Exact fixed-point arithmetic for money and quantities. Values are carried as
 * BigInt "scaled integers" (e.g. 12.345 kg at scale 3 → 12345n), so FIFO
 * costing never accumulates binary floating-point error.
 *
 * Scales used across inventory:
 * - quantities (kg, litros, unidades): 3 decimals
 * - unit prices: 4 decimals
 * - money totals: 2 decimals
 */
export const QTY_SCALE = 3;
export const PRICE_SCALE = 4;
export const MONEY_SCALE = 2;

const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

/** '12.5' (scale 3) → 12500n. Throws on more decimals than `scale`. */
export function toScaled(value: string | number, scale: number): bigint {
  const text = typeof value === 'number' ? numberToPlain(value) : value.trim();
  const match = DECIMAL.exec(text);
  if (!match) throw new Error(`Not a decimal number: ${value}`);
  const [, sign, int, frac = ''] = match;
  if (frac.length > scale) {
    throw new Error(`${value} has more than ${scale} decimal places`);
  }
  const digits = BigInt(int + frac.padEnd(scale, '0'));
  return sign ? -digits : digits;
}

/** 12500n (scale 3) → '12.500'. */
export function fromScaled(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = (negative ? -value : value)
    .toString()
    .padStart(scale + 1, '0');
  const int = digits.slice(0, digits.length - scale);
  const frac = digits.slice(digits.length - scale);
  return `${negative ? '-' : ''}${int}${scale ? `.${frac}` : ''}`;
}

/** Changes scale, rounding half away from zero when reducing precision. */
export function rescale(value: bigint, from: number, to: number): bigint {
  if (to >= from) return value * 10n ** BigInt(to - from);
  const divisor = 10n ** BigInt(from - to);
  const half = divisor / 2n;
  const adjusted = value < 0n ? value - half : value + half;
  return adjusted / divisor;
}

/** Integer division rounded half away from zero (d must be non-zero). */
export function divRound(n: bigint, d: bigint): bigint {
  if (d === 0n) throw new Error('Division by zero');
  const negative = n < 0n !== d < 0n;
  const absN = n < 0n ? -n : n;
  const absD = d < 0n ? -d : d;
  const q = (absN * 2n + absD) / (absD * 2n);
  return negative ? -q : q;
}

/**
 * a / b at `scale` decimals, rounded half away from zero. `a` and `b` must
 * share the same scale (e.g. both money at scale 2).
 */
export function ratio(a: bigint, b: bigint, scale: number): bigint {
  return divRound(a * 10n ** BigInt(scale), b);
}

/** Unit price (scale 4) of a purchase: monto (scale 2) / cantidad (scale 3). */
export function unitPrice(monto: bigint, cantidad: bigint): bigint {
  return ratio(rescale(monto, MONEY_SCALE, QTY_SCALE), cantidad, PRICE_SCALE);
}

/** quantity × unit price, as money (scale 2), rounded half away from zero. */
export function lineCost(quantity: bigint, unitPrice: bigint): bigint {
  return rescale(quantity * unitPrice, QTY_SCALE + PRICE_SCALE, MONEY_SCALE);
}

/** Plain decimal text for a JS number, avoiding exponent notation. */
function numberToPlain(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`Not a finite number: ${value}`);
  const text = String(value);
  if (!/e/i.test(text)) return text;
  return value.toFixed(20).replace(/\.?0+$/, '');
}
