import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Farm } from '../farms/entities/farm.entity.js';
import { ActiveCycleChecker } from '../farms/active-cycle-checker.js';
import { CycleActiveChecker } from './cycle-active-checker.js';
import { CyclesController } from './cycles.controller.js';
import { CyclesService } from './cycles.service.js';
import { Cycle } from './entities/cycle.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Cycle, Farm])],
  controllers: [CyclesController],
  providers: [
    CyclesService,
    { provide: ActiveCycleChecker, useClass: CycleActiveChecker },
  ],
  // FarmsModule imports this module to get the real deactivation check.
  exports: [ActiveCycleChecker, CyclesService],
})
export class CyclesModule {}
