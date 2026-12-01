const { Prisma } = require('@prisma/client');
const { AppError } = require('../errors');

const body = (code, message, details) => ({ error: { code, message, ...(details ? { details } : {}) } });

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json(body(err.code, err.message, err.details));
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(body('INVALID_JSON', 'Request body is not valid JSON'));
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json(body('UNIQUE_VIOLATION', 'A record with these values already exists'));
    }
    if (err.code === 'P2025') {
      return res.status(404).json(body('NOT_FOUND', 'Record not found'));
    }
  }
  console.error(err);
  return res.status(500).json(body('INTERNAL', 'Something went wrong'));
}

const notFoundHandler = (req, res) =>
  res.status(404).json(body('NOT_FOUND', `No route for ${req.method} ${req.path}`));

module.exports = { errorHandler, notFoundHandler };