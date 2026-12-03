import { ZodError } from 'zod';
import { sendError } from '../utils/apiResponse.js';

/**
 * Validate req[source] ('body' | 'query' | 'params') against a Zod schema.
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      const parsed = schema.parse(req[source] ?? {});
      req[source] = parsed;
      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        const details = err.errors.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        }));
        return sendError(res, 400, 'VALIDATION_ERROR', 'Invalid input', details);
      }
      return next(err);
    }
  };
}

export default validate;
