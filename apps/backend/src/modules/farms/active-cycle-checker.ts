import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/**
 * Answers "does this farm have a Cycle with status ACTIVO?" for the
 * deactivation rule (INSTRUCTIONS.md 4.8).
 *
 * The Cycle entity arrives in Stage 5, so Stage 4 only defines the contract
 * and wires a stub. Stage 5 replaces the provider in FarmsModule with a
 * Cycle-backed implementation; FarmsService does not change.
 */
export abstract class ActiveCycleChecker {
  abstract hasActiveCycle(
    farmId: string,
    manager: EntityManager,
  ): Promise<boolean>;
}

/** Stage 4 stub: no cycles can exist yet, so nothing blocks deactivation. */
@Injectable()
export class NoCyclesYetChecker extends ActiveCycleChecker {
  hasActiveCycle(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
