const jwt = require('jsonwebtoken');
const prisma = require('../prisma');
const { jwtSecret } = require('../config');
const { unauthorized, forbidden } = require('../errors');

/**
 * Verifies the bearer token, then loads the user from the database on EVERY request.
 * The token only carries the user id. Role and isActive always come from the database,
 * so deactivating a user or changing a role takes effect immediately.
 * Express 5 forwards thrown errors from async handlers to the error middleware.
 */
async function authenticate(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized('Missing bearer token');

  let payload;
  try {
    payload = jwt.verify(token, jwtSecret);
  } catch {
    throw unauthorized('Invalid or expired token');
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, email: true, name: true, role: true, isActive: true },
  });
  if (!user || !user.isActive) throw unauthorized('Account not found or deactivated');

  req.user = user;
  next();
}

/** Enforced on the server: hiding a button in the UI is not access control. */
const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) throw unauthorized();
  if (!roles.includes(req.user.role)) {
    throw forbidden(`This action requires the ${roles.join(' or ').toLowerCase()} role`);
  }
  next();
};

module.exports = { authenticate, requireRole };