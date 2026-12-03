import bcrypt from 'bcrypt';
import User from '../../models/User.js';
import RevokedToken from '../../models/RevokedToken.js';
import AppError from '../../utils/appError.js';
import { signAccessToken } from '../../utils/jwt.js';
import { formatUserProfile } from '../../utils/sanitize.js';
import { calculateProfileCompleteness } from '../../utils/completeness.js';

const BCRYPT_ROUNDS = 10;

export async function registerUser({ name, email, password, role = 'BUILDER', username }) {
  const existing = await User.findOne({ email });
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  if (username) {
    const existingUsername = await User.findOne({ username });
    if (existingUsername) {
      throw new AppError(409, 'USERNAME_EXISTS', 'Username is already taken');
    }
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const organiserStatus = role === 'ORGANISER' ? 'PENDING' : 'NONE';

  const userDoc = new User({
    name,
    email,
    passwordHash,
    role,
    organiserStatus,
    ...(username ? { username } : {}),
  });
  userDoc.completeness = calculateProfileCompleteness(userDoc);
  await userDoc.save();

  const accessToken = signAccessToken(userDoc);
  return {
    accessToken,
    user: formatUserProfile(userDoc, { includePrivate: true, includeSelfEmail: true }),
  };
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (user.isBanned) {
    throw new AppError(403, 'ACCOUNT_BANNED', 'Your account has been suspended');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  user.lastActiveAt = new Date();
  await user.save();

  const accessToken = signAccessToken(user);
  return {
    accessToken,
    user: formatUserProfile(user, { includePrivate: true, includeSelfEmail: true }),
  };
}

export async function logoutUser(user, tokenPayload, { allSessions = false } = {}) {
  if (allSessions) {
    await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
  } else if (tokenPayload?.jti) {
    const expiresAt = tokenPayload.exp
      ? new Date(tokenPayload.exp * 1000)
      : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await RevokedToken.updateOne(
      { jti: tokenPayload.jti },
      { $setOnInsert: { jti: tokenPayload.jti, userId: user._id, expiresAt } },
      { upsert: true }
    );
  }
  return { loggedOut: true, allSessions };
}

export async function approveOrganiser(userId, status) {
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'User not found');
  }
  if (user.role !== 'ORGANISER') {
    throw new AppError(400, 'INVALID_ROLE', 'Target user is not an organiser account');
  }

  user.organiserStatus = status;
  await user.save();

  return formatUserProfile(user, { includePrivate: true, includeSelfEmail: true });
}
