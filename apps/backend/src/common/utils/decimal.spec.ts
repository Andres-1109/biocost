import {
  divRound,
  fromScaled,
  lineCost,
  MONEY_SCALE,
  PRICE_SCALE,
  QTY_SCALE,
  ratio,
  rescale,
  toScaled,
  unitPrice,
} from './decimal.js';
import { cleanName, normalizeName } from './names.js';

describe('decimal', () => {
  it('parses and formats exactly', () => {
    expect(toScaled('12.5', QTY_SCALE)).toBe(12500n);
    expect(toScaled(0.1, QTY_SCALE)).toBe(100n);
    expect(toScaled('-3', QTY_SCALE)).toBe(-3000n);
    expect(toScaled('60000', PRICE_SCALE)).toBe(600000000n);
    expect(fromScaled(12500n, QTY_SCALE)).toBe('12.500');
    expect(fromScaled(-5n, QTY_SCALE)).toBe('-0.005');
    expect(fromScaled(0n, MONEY_SCALE)).toBe('0.00');
  });

  it('rejects malformed input and excess precision', () => {
    expect(() => toScaled('1.2345', QTY_SCALE)).toThrow();
    expect(() => toScaled('abc', QTY_SCALE)).toThrow();
    expect(() => toScaled(Number.NaN, QTY_SCALE)).toThrow();
  });

  it('has no floating point drift (0.1 + 0.2)', () => {
    const sum = toScaled(0.1, QTY_SCALE) + toScaled(0.2, QTY_SCALE);
    expect(fromScaled(sum, QTY_SCALE)).toBe('0.300');
  });

  it('rounds half away from zero when reducing scale', () => {
    expect(rescale(125n, 2, 1)).toBe(13n);
    expect(rescale(124n, 2, 1)).toBe(12n);
    expect(rescale(-125n, 2, 1)).toBe(-13n);
    expect(rescale(5n, 0, 2)).toBe(500n);
  });

  it('costs quantity × unit price to the cent', () => {
    // 12.345 kg × $2,500.5555/kg = 30,006.666 + 862.6916475 = 30,869.3576…
    expect(
      fromScaled(
        lineCost(
          toScaled('12.345', QTY_SCALE),
          toScaled('2500.5555', PRICE_SCALE),
        ),
        MONEY_SCALE,
      ),
    ).toBe('30869.36');
  });
});

describe('division helpers', () => {
  it('divRound rounds half away from zero', () => {
    expect(divRound(5n, 2n)).toBe(3n);
    expect(divRound(4n, 3n)).toBe(1n);
    expect(divRound(-5n, 2n)).toBe(-3n);
    expect(divRound(7n, -2n)).toBe(-4n);
    expect(() => divRound(1n, 0n)).toThrow();
  });

  it('computes a purchase unit price exactly', () => {
    // $1.200.000 for 20 kg → $60.000/kg
    expect(
      fromScaled(
        unitPrice(toScaled('1200000', MONEY_SCALE), toScaled('20', QTY_SCALE)),
        PRICE_SCALE,
      ),
    ).toBe('60000.0000');
    // $100 for 3 kg → 33.3333…
    expect(
      fromScaled(
        unitPrice(toScaled('100', MONEY_SCALE), toScaled('3', QTY_SCALE)),
        PRICE_SCALE,
      ),
    ).toBe('33.3333');
  });

  it('computes a margin percentage', () => {
    // utilidad 250.000 / ingresos 1.000.000 → 25 %
    expect(
      fromScaled(
        ratio(
          toScaled('250000', MONEY_SCALE) * 100n,
          toScaled('1000000', MONEY_SCALE),
          4,
        ),
        4,
      ),
    ).toBe('25.0000');
    // negative margin
    expect(
      fromScaled(
        ratio(
          toScaled('-1', MONEY_SCALE) * 100n,
          toScaled('3', MONEY_SCALE),
          4,
        ),
        4,
      ),
    ).toBe('-33.3333');
  });
});

describe('names', () => {
  it('cleans display names', () => {
    expect(cleanName('  Mojarra   Roja ')).toBe('Mojarra Roja');
  });

  it('normalizes near-duplicates to the same key', () => {
    const key = normalizeName('Concentrado 40% Proteína');
    expect(normalizeName('  concentrado 40  proteina ')).toBe(key);
    expect(normalizeName('CONCENTRADO-40%-PROTEÍNA')).toBe(key);
    expect(normalizeName('Mojarra roja')).toBe(normalizeName('mojarra  ROJA'));
    expect(normalizeName('Tilapia')).not.toBe(normalizeName('Tilapia roja'));
  });
});
