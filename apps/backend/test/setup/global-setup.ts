import { execSync } from 'node:child_process';
import { Client } from 'pg';
import { E2E_ENV } from './e2e-env.js';

/**
 * Recreates the e2e database from scratch and applies every migration, so
 * e2e runs never touch the development database.
 */
export default async function globalSetup() {
  try {
    process.loadEnvFile();
  } catch {
    // CI provides the environment directly.
  }
  const env: NodeJS.ProcessEnv = { ...process.env, ...E2E_ENV };

  const admin = new Client({
    host: env.DB_HOST,
    port: Number(env.DB_PORT),
    user: env.DB_USERNAME,
    password: env.DB_PASSWORD,
    database: 'postgres',
  });
  await admin.connect();
  await admin.query(
    `DROP DATABASE IF EXISTS "${E2E_ENV.DB_NAME}" WITH (FORCE)`,
  );
  await admin.query(`CREATE DATABASE "${E2E_ENV.DB_NAME}"`);
  await admin.end();

  execSync('npm run migration:run', { env, stdio: 'ignore' });
}
