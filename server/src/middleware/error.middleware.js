import { ZodError } from 'zod';
import AppError from '../utils/appError.js';
import { sendError } from '../utils/apiResponse.js';

export function notFoundHandler(req, res) {
  return sendError(res, 404, 'NOT_FOUND', `Route not found: ${req.method} ${req.originalUrl}`);
}

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.errors.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', details);
  }

  if (err?.name === 'ValidationError') {
    const details = Object.values(err.errors || {}).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return sendError(res, 400, 'VALIDATION_ERROR', 'Validation failed', details);
  }

  if (err?.name === 'CastError') {
    return sendError(res, 400, 'VALIDATION_ERROR', `Invalid ${err.path || 'identifier'}`);
  }

  if (err?.code === 11000) {
    const fields = Object.keys(err.keyPattern || err.keyValue || {});
    return sendError(res, 409, 'CONFLICT', 'Resource already exists', [
      { fields, message: 'Duplicate key violation' },
    ]);
  }

  if (err?.name === 'JsonWebTokenError' || err?.name === 'TokenExpiredError') {
    return sendError(res, 401, 'UNAUTHENTICATED', 'Invalid or expired authentication token');
  }

  if (Number.isInteger(err?.status) && err?.code) {
    return sendError(res, err.status, err.code, err.message, err.details || []);
  }

  return sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error');
}
