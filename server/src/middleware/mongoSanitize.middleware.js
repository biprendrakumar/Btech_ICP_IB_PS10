import { stripMongoOperators } from '../utils/sanitize.js';

export function mongoSanitizeMiddleware(req, res, next) {
  if (req.body && typeof req.body === 'object') {
    req.body = stripMongoOperators(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    const cleanQuery = stripMongoOperators(req.query);
    for (const k of Object.keys(req.query)) {
      delete req.query[k];
    }
    Object.assign(req.query, cleanQuery);
  }
  if (req.params && typeof req.params === 'object') {
    req.params = stripMongoOperators(req.params);
  }
  return next();
}

export default mongoSanitizeMiddleware;
