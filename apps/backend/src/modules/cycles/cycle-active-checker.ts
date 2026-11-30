import { Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { ActiveCycleChecker } from '../farms/active-cycle-checker.js';
import { Cycle, CycleStatus } from './entities/cycle.entity.js';

/**
 * Cycle-backed implementation of the farm deactivation rule (INSTRUCTIONS.md
 * 4.8). Replaces the Stage 4 stub; runs in the caller's transaction so it sees
 * the same locked state as FarmsService.deactivate.
 */
@Injectable()
export class CycleActiveChecker extends ActiveCycleChecker {
  hasActiveCycle(farmId: string, manager: EntityManager): Promise<boolean> {
    return manager
      .getRepository(Cycle)
      .exists({ where: { farmId, status: CycleStatus.ACTIVO } });
  }
}
