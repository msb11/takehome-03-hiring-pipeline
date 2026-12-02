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
const notFound = (message = 'Not found', code = 'NOT_FOUND') => new AppError(404, code, message);
const conflict = (message, code = 'CONFLICT', details) => new AppError(409, code, message, details);
const invalidTransition = (message) => new AppError(422, 'INVALID_TRANSITION', message);
const unprocessable = (message, code = 'UNPROCESSABLE', details) => new AppError(422, code, message, details);

module.exports = { AppError, badRequest, unauthorized, forbidden, notFound, conflict, invalidTransition, unprocessable };