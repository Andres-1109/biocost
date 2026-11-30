import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/auth.decorators.js';

@Controller('health')
export class HealthController {
  // Used by the frontend warm-up ping before flushing the offline queue.
  @Public()
  @Get()
  check() {
    return { status: 'ok' };
  }
}
