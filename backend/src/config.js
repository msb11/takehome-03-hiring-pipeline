require('dotenv').config({ quiet: true });

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret) {
  throw new Error('JWT_SECRET is required (see .env.example)');
}

module.exports = {
  port: Number(process.env.PORT) || 4000,
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  // Comma-separated list of allowed browser origins, e.g. "http://localhost:5173,https://app.vercel.app"
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  // One constant for "stalled": used by the alerts query and mirrored in prisma/seed.js.
  stallDays: 10,
};