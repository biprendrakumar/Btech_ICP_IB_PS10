import User from '../models/User.js';
import RevokedToken from '../models/RevokedToken.js';
import AppError from '../utils/appError.js';
import { extractBearerToken, verifyAccessToken } from '../utils/jwt.js';

/**
 * Shared token verification + revocation + ban check usable by both Express and Socket.IO (Member 3).
 */
export async function authenticateToken(token) {
  if (!token) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Authentication required');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired access token');
  }

  if (!payload?.sub) {
    throw new AppError(401, 'UNAUTHENTICATED', 'Malformed authentication token');
  }

  if (payload.jti) {
    const revoked = await RevokedToken.exists({ jti: payload.jti });
    if (revoked) {
      throw new AppError(401, 'TOKEN_REVOKED', 'Token has been invalidated');
    }
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new AppError(401, 'UNAUTHENTICATED', 'User account not found');
  }

  if (Number(user.tokenVersion || 0) !== Number(payload.tv || 0)) {
    throw new AppError(401, 'TOKEN_REVOKED', 'Session has been invalidated');
  }

  if (user.isBanned) {
    throw new AppError(403, 'ACCOUNT_BANNED', 'Your account has been suspended');
  }

  return { user, tokenPayload: payload };
}

export async function authenticate(req, res, next) {
  try {
    const token = extractBearerToken(req.headers.authorization);
    const { user, tokenPayload } = await authenticateToken(token);
    req.user = user;
    req.tokenPayload = tokenPayload;
    // Update lastActiveAt asynchronously without blocking request
    User.updateOne({ _id: user._id }, { $set: { lastActiveAt: new Date() } }).catch(() => {});
    return next();
  } catch (err) {
    return next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
    }
    return next();
  };
}

export function requireApprovedOrganiser(req, res, next) {
  if (!req.user) {
    return next(new AppError(401, 'UNAUTHENTICATED', 'Authentication required'));
  }
  if (req.user.role === 'ADMIN') {
    return next();
  }
  if (req.user.role !== 'ORGANISER' || req.user.organiserStatus !== 'APPROVED') {
    return next(
      new AppError(403, 'ORGANISER_NOT_APPROVED', 'Organiser account requires admin approval')
    );
  }
  return next();
}
