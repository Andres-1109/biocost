import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  ActiveCycleChecker,
  NoCyclesYetChecker,
} from './active-cycle-checker.js';
import { Farm } from './entities/farm.entity.js';
import { FarmsController } from './farms.controller.js';
import { FarmsService } from './farms.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Farm])],
  controllers: [FarmsController],
  providers: [
    FarmsService,
    // Stage 5 swaps this for the Cycle-backed implementation.
    { provide: ActiveCycleChecker, useClass: NoCyclesYetChecker },
  ],
  exports: [FarmsService, ActiveCycleChecker],
})
export class FarmsModule {}
