import { CATEGORY_RULES } from './category-rules.js';
import {
  TransactionCategory as C,
  TransactionType,
} from './entities/transaction.entity.js';

/**
 * Stage 11 — the category table is the single source of truth for which
 * transaction moves which stock. A wrong direction here (purchase vs.
 * consumption, increment vs. decrement) would corrupt inventory silently.
 */
const ALL = Object.values(C);
const PURCHASES = [C.ALIMENTO_CONCENTRADO, C.INSUMOS_QUIMICOS];

describe('CATEGORY_RULES', () => {
  it('covers every category', () => {
    expect(Object.keys(CATEGORY_RULES).sort()).toEqual([...ALL].sort());
  });

  it('insumo purchases open a lot, are cycle-less EGRESOS, and move no fish', () => {
    for (const categoria of PURCHASES) {
      const rule = CATEGORY_RULES[categoria];
      expect(rule.type).toBe(TransactionType.EGRESO);
      expect(rule.purchaseLot).toBe(true);
      expect(rule.cycle).toBe('forbidden');
      expect(rule.insumo).toBe('required');
      expect(rule.proveedor).toBe('required');
      expect(rule.cantidad).toBe('required');
      expect(rule.fishStock).toBeUndefined();
    }
    expect(CATEGORY_RULES[C.ALIMENTO_CONCENTRADO].insumoCategoria).toBe(
      'ALIMENTO',
    );
    expect(CATEGORY_RULES[C.INSUMOS_QUIMICOS].insumoCategoria).toBe('QUIMICO');
  });

  it('no other category opens a purchase lot, and all of them need a cycle', () => {
    for (const categoria of ALL.filter((c) => !PURCHASES.includes(c))) {
      expect(CATEGORY_RULES[categoria].purchaseLot).toBeUndefined();
      expect(CATEGORY_RULES[categoria].cycle).toBe('required');
      expect(CATEGORY_RULES[categoria].insumo).toBe('forbidden');
    }
  });

  it('alevinos ADD fish and venta de pescado REMOVES them; nothing else moves fish', () => {
    expect(CATEGORY_RULES[C.ALEVINOS].fishStock).toBe(1);
    expect(CATEGORY_RULES[C.ALEVINOS].type).toBe(TransactionType.EGRESO);
    expect(CATEGORY_RULES[C.VENTA_PESCADO].fishStock).toBe(-1);
    expect(CATEGORY_RULES[C.VENTA_PESCADO].type).toBe(TransactionType.INGRESO);
    for (const categoria of [C.ALEVINOS, C.VENTA_PESCADO]) {
      expect(CATEGORY_RULES[categoria].especie).toBe('required');
      // Fish count is required for a sale billed per kg too (4.6).
      expect(CATEGORY_RULES[categoria].cantidadPeces).toBe('required');
    }
    const movers = ALL.filter((c) => CATEGORY_RULES[c].fishStock !== undefined);
    expect(movers.sort()).toEqual([C.ALEVINOS, C.VENTA_PESCADO].sort());
  });

  it('labor and maintenance need a tipo de servicio of their own category', () => {
    expect(CATEGORY_RULES[C.MANO_DE_OBRA].tipoServicioCategoria).toBe(
      'MANO_DE_OBRA',
    );
    expect(CATEGORY_RULES[C.MANTENIMIENTO].tipoServicioCategoria).toBe(
      'MANTENIMIENTO',
    );
  });

  it('assigns INGRESO only to the three income categories', () => {
    const ingresos = ALL.filter(
      (c) => CATEGORY_RULES[c].type === TransactionType.INGRESO,
    );
    expect(ingresos.sort()).toEqual(
      [C.VENTA_PESCADO, C.VENTA_SUBPRODUCTOS, C.OTROS_INGRESOS].sort(),
    );
  });
});
