/**
 * Standard TeamUp success response envelope.
 */
export function sendSuccess(res, status = 200, data = {}, message = 'Operation successful') {
  return res.status(status).json({
    success: true,
    data,
    message,
  });
}

/**
 * Standard TeamUp error response envelope.
 */
export function sendError(res, status = 500, code = 'INTERNAL_ERROR', message = 'Internal server error', details = []) {
  return res.status(status).json({
    success: false,
    error: {
      code,
      message,
      details,
    },
  });
}
