import Joi from 'joi';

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
  ENCRYPTION_KEY: Joi.string().required(),
  CLOUDFLARE_R2_ACCOUNT_ID: Joi.string().allow('').default(''),
  CLOUDFLARE_R2_ACCESS_KEY_ID: Joi.string().allow('').default(''),
  CLOUDFLARE_R2_SECRET_ACCESS_KEY: Joi.string().allow('').default(''),
  CLOUDFLARE_R2_BUCKET_NAME: Joi.string().allow('').default(''),
  RESEND_API_KEY: Joi.string().allow('').default(''),
  FRONTEND_URL: Joi.string().uri().default('http://localhost:3000'),
});
