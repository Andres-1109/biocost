import { Controller, Get } from '@nestjs/common';

@Controller('health')
export class HealthController {
  // Used by the frontend warm-up ping before flushing the offline queue.
  @Get()
  check() {
    return { status: 'ok' };
  }
}
