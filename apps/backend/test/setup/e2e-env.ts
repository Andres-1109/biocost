// Overrides applied to every e2e run (process.env wins over .env).
export const E2E_ENV = {
  NODE_ENV: 'test',
  DB_NAME: 'biocost_test',
  // Never send real email from tests; EmailService logs instead.
  RESEND_API_KEY: '',
};
