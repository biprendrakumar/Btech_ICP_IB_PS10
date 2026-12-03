import mongoose from 'mongoose';
import env from './env.js';

let isConnected = false;

/**
 * Connect to MongoDB via Mongoose once and reuse the active connection.
 */
export async function connectDB(uri = env.MONGODB_URI) {
  if (isConnected && mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, {
    autoIndex: true,
    serverSelectionTimeoutMS: 5000,
  });
  isConnected = true;
  return mongoose.connection;
}

export async function disconnectDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  isConnected = false;
}

/**
 * Run an async callback inside a Mongoose transaction when supported by a replica set.
 * Falls back gracefully to direct execution when running against a standalone MongoDB
 * instance or mocked unit environment without replica-set sessions.
 */
export async function runWithTransaction(work) {
  if (mongoose.connection.readyState !== 1) {
    return work(null);
  }

  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || '');
    const isUnsupportedStandalone =
      err?.code === 20 ||
      msg.includes('Transaction numbers are only allowed on a replica set member') ||
      msg.includes('sessions are not supported') ||
      msg.includes('ReplicaSetNoPrimary');

    if (isUnsupportedStandalone) {
      return work(null);
    }
    throw err;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
