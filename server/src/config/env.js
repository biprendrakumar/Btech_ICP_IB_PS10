import dotenv from 'dotenv';

dotenv.config();

const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET environment variable must be set in production');
}

export const env = Object.freeze({
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 5000,
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/teamup?replicaSet=rs0',
  JWT_SECRET:
    process.env.JWT_SECRET ||
    (isTest ? 'test-only-jwt-secret-do-not-use-in-prod-32chars' : 'dev-local-jwt-secret-change-me-32chars'),
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '7d',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:5173',
  ADMIN_EMAIL: process.env.ADMIN_EMAIL || 'admin@teamup.dev',
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
});

export default env;
