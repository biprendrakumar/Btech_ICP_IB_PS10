import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import env from '../config/env.js';

/**
 * Sign a JWT access token carrying userId, role, tokenVersion, and unique jti.
 */
export function signAccessToken(user) {
  const jti = crypto.randomUUID();
  const payload = {
    sub: String(user._id || user.id),
    role: user.role,
    tv: Number(user.tokenVersion || 0),
    jti,
  };

  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN,
    issuer: 'teamup-api',
  });
}

/**
 * Shared JWT verification helper used by Express middleware and Member 3's Socket.IO auth.
 */
export function verifyAccessToken(token) {
  if (!token || typeof token !== 'string') {
    throw new Error('Missing access token');
  }

  return jwt.verify(token, env.JWT_SECRET, {
    issuer: 'teamup-api',
  });
}

/**
 * Extract bearer token from an Authorization header or socket handshake.
 */
export function extractBearerToken(headerValue) {
  if (!headerValue || typeof headerValue !== 'string') return null;
  const parts = headerValue.trim().split(/\s+/);
  if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
    return parts[1];
  }
  return null;
}
