import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env') });

const env = process.env;

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT) || 5000,
  mongoUri: env.MONGO_URI,
  jwtSecret: env.JWT_SECRET || 'cellivo-secret',
  accessTokenTtl: env.ACCESS_TOKEN_TTL || '30d',
  clientUrl: (env.CLIENT_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  trustProxy: env.TRUST_PROXY ? Number(env.TRUST_PROXY) : 0,
  authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX) || 10000,
  trialDays: Number(env.TRIAL_DAYS) || 14,
  paymentGateway: env.PAYMENT_GATEWAY || 'test',
  suspendAfterDays: Number(env.SUSPEND_AFTER_DAYS) || 7,
  subscriptionTaxPercent: Number(env.SUBSCRIPTION_TAX_PERCENT) || 0,
  billingJobMinutes: env.BILLING_JOB_MINUTES === undefined ? 60 : Number(env.BILLING_JOB_MINUTES),
  adminIpAllowList: (env.ADMIN_IP_ALLOWLIST || '').split(',').map((s) => s.trim()).filter(Boolean),
  bcryptCost: env.NODE_ENV === 'test' ? 4 : 4,
  isDev: env.NODE_ENV === 'development',
  posPinPepper: env.POS_PIN_PEPPER || 'cellivo-pos-pin-default-pepper-2026',
  encryptionKey: env.ENCRYPTION_KEY || env.JWT_SECRET || 'cellivo-default-encryption-secret-32b',
};

export function assertConfig() {
  var missing = ['JWT_SECRET', 'MONGO_URI'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Missing required environment variable(s): ${missing.join(', ')}`);
  // Warn, don't crash: refusing to boot would take a live site down. Fix the env var, then redeploy.
  if (config.env === 'production') {
    if (env.JWT_SECRET.length < 32) console.error('[SECURITY] JWT_SECRET is shorter than 32 characters. Rotate it to a 48+ byte random value.');
    if (!config.adminIpAllowList.length) console.error('[SECURITY] ADMIN_IP_ALLOWLIST is empty: /api/admin accepts logins from any IP.');
    if (!config.trustProxy) console.error('[SECURITY] TRUST_PROXY is 0: behind a proxy/Vercel all clients share one IP, so rate limits and lockouts hit everyone. Set TRUST_PROXY=1.');
  }
}
