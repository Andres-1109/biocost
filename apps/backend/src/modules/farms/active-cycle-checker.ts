import type { EntityManager } from 'typeorm';

/**
 * Answers "does this farm have a Cycle with status ACTIVO?" for the
 * deactivation rule (INSTRUCTIONS.md 4.8). It is a contract so the farms
 * module doesn't depend on the cycles module's internals; CyclesModule
 * provides the real implementation (CycleActiveChecker).
 */
export abstract class ActiveCycleChecker {
  abstract hasActiveCycle(
    farmId: string,
    manager: EntityManager,
  ): Promise<boolean>;
}
