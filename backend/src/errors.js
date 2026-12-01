/**
 * One error type for everything we expect to go wrong.
 * The error handler turns it into: { error: { code, message, details? } }
 */
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const badRequest = (message, details) => new AppError(400, 'BAD_REQUEST', message, details);
const unauthorized = (message = 'Authentication required') => new AppError(401, 'UNAUTHENTICATED', message);
const forbidden = (message = 'You do not have permission to do this') => new AppError(403, 'FORBIDDEN', message);
const notFound = (message = 'Not found') => new AppError(404, 'NOT_FOUND', message);
// 409: the request was fine but the world changed under it (concurrent edit, duplicate).
const conflict = (message, code = 'CONFLICT', details) => new AppError(409, code, message, details);
// 422: the request is well-formed but breaks a pipeline rule (e.g. skipping a stage).
const invalidTransition = (message) => new AppError(422, 'INVALID_TRANSITION', message);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, invalidTransition };