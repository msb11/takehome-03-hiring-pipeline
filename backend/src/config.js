require('dotenv').config({ quiet: true });

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error('JWT_SECRET is required (see .env.example)');
}
if (jwtSecret.length < 32 || /replace-with/i.test(jwtSecret)) {
  throw new Error('JWT_SECRET must be a real random string of at least 32 characters');
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  stallDays: 10,
};