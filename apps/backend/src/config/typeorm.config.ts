import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSourceOptions } from 'typeorm';

const srcDir = join(dirname(fileURLToPath(import.meta.url)), '..');

type Env = (key: string) => string | undefined;

/** Shared by the Nest app and the TypeORM CLI data source. */
export function buildDataSourceOptions(env: Env): DataSourceOptions {
  return {
    type: 'postgres',
    // gen_random_uuid() is built into PostgreSQL 13+ (and Neon); no extension.
    uuidExtension: 'pgcrypto',
    host: env('DB_HOST') ?? 'localhost',
    port: Number(env('DB_PORT') ?? 5432),
    username: env('DB_USERNAME'),
    password: env('DB_PASSWORD'),
    database: env('DB_NAME'),
    ssl: env('DB_SSL') === 'true' ? { rejectUnauthorized: false } : false,
    entities: [join(srcDir, 'modules/**/entities/*.entity.js')],
    migrations: [join(srcDir, 'database/migrations/*.js')],
    // Schema changes go through migrations (src/database/migrations), never sync.
    synchronize: false,
  };
}

export const typeOrmConfigFactory = (
  config: ConfigService,
): TypeOrmModuleOptions => ({
  ...buildDataSourceOptions((key) => config.get<string>(key)?.toString()),
  // Entities are registered per module via TypeOrmModule.forFeature.
  entities: undefined,
  autoLoadEntities: true,
  migrationsRun: true,
});
