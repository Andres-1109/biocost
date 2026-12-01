import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { HealthModule } from './../src/modules/health/health.module.js';
import { HttpExceptionFilter } from './../src/common/filters/http-exception.filter.js';
import { ResponseInterceptor } from './../src/common/interceptors/response.interceptor.js';

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [HealthModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('GET /health returns the uniform success format', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual({ status: 'ok' });
  });

  it('unknown route returns the uniform error format', async () => {
    const res = await request(app.getHttpServer()).get('/nope').expect(404);
    expect(res.body.success).toBe(false);
    expect(res.body.statusCode).toBe(404);
  });

  afterEach(async () => {
    await app.close();
  });
});
