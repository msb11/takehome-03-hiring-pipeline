const express = require('express');
const cors = require('cors');
const prisma = require('./prisma');
const { corsOrigins } = require('./config');
const { authenticate } = require('./middleware/auth');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
const applicationRoutes = require('./routes/applications');

const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: corsOrigins }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
// Everything below requires a valid, active user. Role checks happen per route.
app.use('/api/applications', authenticate, applicationRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;