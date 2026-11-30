import { DataSource } from 'typeorm';
import { buildDataSourceOptions } from '../config/typeorm.config.js';

// Used by the TypeORM CLI (npm run migration:*), which runs outside Nest.
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on the real environment (e.g. Render).
}

export default new DataSource(
  buildDataSourceOptions((key) => process.env[key]),
);
