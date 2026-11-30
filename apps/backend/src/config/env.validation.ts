import Joi from 'joi';
import { parseEncryptionKey } from '../common/encryption/encryption.js';

// Optional locally (features degrade gracefully), mandatory in production.
const requiredInProduction = Joi.string()
  .allow('')
  .default('')
  .when('NODE_ENV', {
    is: 'production',
    then: Joi.string().required(),
  });

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  PORT: Joi.number().default(3001),
  DB_HOST: Joi.string().default('localhost'),
  DB_PORT: Joi.number().default(5432),
  DB_USERNAME: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  DB_SSL: Joi.boolean().default(false),
  JWT_ACCESS_SECRET: Joi.string().required(),
  JWT_ACCESS_EXPIRES_IN: Joi.string().default('15m'),
  JWT_REFRESH_SECRET: Joi.string().required(),
  JWT_REFRESH_EXPIRES_IN: Joi.string().default('7d'),
  ENCRYPTION_KEY: Joi.string()
    .required()
    .custom((value: string) => {
      parseEncryptionKey(value);
      return value;
    }, '32-byte AES key'),
  CLOUDFLARE_R2_ACCOUNT_ID: requiredInProduction,
  CLOUDFLARE_R2_ACCESS_KEY_ID: requiredInProduction,
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: requiredInProduction,
  CLOUDFLARE_R2_BUCKET_NAME: requiredInProduction,
  CLOUDFLARE_R2_PUBLIC_URL: requiredInProduction,
  RESEND_API_KEY: requiredInProduction,
  EMAIL_FROM: Joi.string().default('Biocost <onboarding@resend.dev>'),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),
});
