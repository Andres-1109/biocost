import {
  fromScaled,
  MONEY_SCALE,
  PRICE_SCALE,
  QTY_SCALE,
  toScaled,
} from '../../common/utils/decimal.js';
import { FifoLot, planFifo } from './fifo.js';

const q = (v: string) => toScaled(v, QTY_SCALE);
const p = (v: string) => toScaled(v, PRICE_SCALE);
const money = (v: bigint) => fromScaled(v, MONEY_SCALE);
const lot = (id: string, remaining: string, price: string): FifoLot => ({
  id,
  remaining: q(remaining),
  unitPrice: p(price),
});

// Oldest first: 10 kg @ $60.000, then 20 kg @ $50.000, then 5 kg @ $55.000.
const LOTS = [
  lot('old', '10', '60000'),
  lot('mid', '20', '50000'),
  lot('new', '5', '55000'),
];
const LATEST = { id: 'new', unitPrice: p('55000') };

describe('planFifo', () => {
  it('draws from the oldest lot first', () => {
    const plan = planFifo(LOTS, q('4'), LATEST);
    expect(plan.draws).toEqual([
      {
        loteId: 'old',
        quantity: q('4'),
        unitPrice: p('60000'),
        cost: 24000000n,
      },
    ]);
    expect(money(plan.totalCost)).toBe('240000.00');
    expect(plan.shortfall).toBe(0n);
  });

  it('exhausts a lot exactly without touching the next one', () => {
    const plan = planFifo(LOTS, q('10'), LATEST);
    expect(plan.draws.map((d) => d.loteId)).toEqual(['old']);
    expect(money(plan.totalCost)).toBe('600000.00');
  });

  it('spans several lots, costing each part at its own price', () => {
    // 10 @ 60.000 + 20 @ 50.000 + 2 @ 55.000 = 600.000 + 1.000.000 + 110.000
    const plan = planFifo(LOTS, q('32'), LATEST);
    expect(
      plan.draws.map((d) => [d.loteId, fromScaled(d.quantity, QTY_SCALE)]),
    ).toEqual([
      ['old', '10.000'],
      ['mid', '20.000'],
      ['new', '2.000'],
    ]);
    expect(money(plan.totalCost)).toBe('1710000.00');
    expect(plan.shortfall).toBe(0n);
  });

  it('is not an average or the latest price', () => {
    // 15 kg: 10 @ 60.000 + 5 @ 50.000 = 850.000. A weighted average price
    // (1.875.000 / 35 kg) would give 803.571; the latest price, 825.000.
    expect(money(planFifo(LOTS, q('15'), LATEST).totalCost)).toBe('850000.00');
  });

  it('skips empty lots', () => {
    const plan = planFifo(
      [lot('empty', '0', '99999'), lot('mid', '20', '50000')],
      q('1'),
      LATEST,
    );
    expect(plan.draws.map((d) => d.loteId)).toEqual(['mid']);
  });

  it('handles fractional quantities exactly', () => {
    const plan = planFifo(
      [lot('a', '0.333', '3000.3333'), lot('b', '1', '1000')],
      q('0.5'),
      null,
    );
    // 0.333 × 3000.3333 = 999.111 → 999.11 ; 0.167 × 1000 = 167.00
    expect(plan.draws.map((d) => money(d.cost))).toEqual(['999.11', '167.00']);
    expect(money(plan.totalCost)).toBe('1166.11');
  });

  it('costs the shortfall at the most recent lot price when stock runs out', () => {
    // 35 kg available; ask for 40 → 5 kg uncovered, priced at 55.000.
    const plan = planFifo(LOTS, q('40'), LATEST);
    expect(plan.shortfall).toBe(q('5'));
    expect(plan.shortfallPricing).toEqual({
      loteId: 'new',
      unitPrice: p('55000'),
      cost: 27500000n,
    });
    // 600.000 + 1.000.000 + 275.000 + 275.000
    expect(money(plan.totalCost)).toBe('2150000.00');
  });

  it('prices the shortfall from the latest lot even if it is already empty', () => {
    const plan = planFifo([], q('2'), { id: 'gone', unitPrice: p('70000') });
    expect(plan.draws).toEqual([]);
    expect(plan.shortfallPricing?.loteId).toBe('gone');
    expect(money(plan.totalCost)).toBe('140000.00');
  });

  it('costs 0 when the insumo was never purchased (caller warns)', () => {
    const plan = planFifo([], q('3'), null);
    expect(plan.shortfall).toBe(q('3'));
    expect(plan.shortfallPricing).toBeNull();
    expect(plan.totalCost).toBe(0n);
  });

  it('does not mutate its inputs', () => {
    const lots = [lot('a', '5', '100')];
    planFifo(lots, q('3'), null);
    expect(lots[0].remaining).toBe(q('5'));
  });

  it('rejects non-positive quantities', () => {
    expect(() => planFifo(LOTS, 0n, LATEST)).toThrow();
    expect(() => planFifo(LOTS, -1n, LATEST)).toThrow();
  });
});
