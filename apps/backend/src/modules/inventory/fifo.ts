import { lineCost } from '../../common/utils/decimal.js';

/** A lot with stock left, in scaled integers (qty scale 3, price scale 4). */
export interface FifoLot {
  id: string;
  remaining: bigint;
  unitPrice: bigint;
}

export interface FifoDraw {
  loteId: string;
  quantity: bigint;
  unitPrice: bigint;
  /** Money at scale 2. */
  cost: bigint;
}

export interface FifoPlan {
  draws: FifoDraw[];
  /** Quantity no lot could cover (≥ 0). */
  shortfall: bigint;
  /** How the shortfall was priced: the most recent lot, if any exists. */
  shortfallPricing: { loteId: string; unitPrice: bigint; cost: bigint } | null;
  /** Sum of every line's cost (money, scale 2). */
  totalCost: bigint;
}

/**
 * FIFO / PEPS costing (INSTRUCTIONS.md 4.4). `lots` must be ordered oldest
 * first (fechaCompra, then creation). Draws each lot down until `quantity` is
 * covered, possibly spanning several lots. Whatever no lot covers is costed at
 * `latest`'s price (the most recent purchase), or at 0 if the insumo was never
 * bought — the caller reports both cases as warnings.
 *
 * Pure: no I/O, no mutation of the inputs.
 */
export function planFifo(
  lots: readonly FifoLot[],
  quantity: bigint,
  latest: { id: string; unitPrice: bigint } | null,
): FifoPlan {
  if (quantity <= 0n) throw new Error('quantity must be positive');

  const draws: FifoDraw[] = [];
  let pending = quantity;

  for (const lot of lots) {
    if (pending === 0n) break;
    if (lot.remaining <= 0n) continue;
    const take = lot.remaining < pending ? lot.remaining : pending;
    draws.push({
      loteId: lot.id,
      quantity: take,
      unitPrice: lot.unitPrice,
      cost: lineCost(take, lot.unitPrice),
    });
    pending -= take;
  }

  const shortfallPricing =
    pending > 0n
      ? latest
        ? {
            loteId: latest.id,
            unitPrice: latest.unitPrice,
            cost: lineCost(pending, latest.unitPrice),
          }
        : null
      : null;

  const totalCost =
    draws.reduce((sum, draw) => sum + draw.cost, 0n) +
    (shortfallPricing?.cost ?? 0n);

  return { draws, shortfall: pending, shortfallPricing, totalCost };
}
