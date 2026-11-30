import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

export const typeOrmConfigFactory = (
  config: ConfigService,
): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: config.get<string>('DB_HOST'),
  port: config.get<number>('DB_PORT'),
  username: config.get<string>('DB_USERNAME'),
  password: config.get<string>('DB_PASSWORD'),
  database: config.get<string>('DB_NAME'),
  ssl: config.get<boolean>('DB_SSL') ? { rejectUnauthorized: false } : false,
  autoLoadEntities: true,
  // Schema changes go through migrations (src/database/migrations), never sync.
  synchronize: false,
});
