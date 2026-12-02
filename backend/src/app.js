const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const prisma = require('./prisma');
const { corsOrigins } = require('./config');
const { authenticate } = require('./middleware/auth');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const requestLogger = require('./middleware/requestLogger');
const authRoutes = require('./routes/auth');
const bulkRoutes = require('./routes/bulk');
const applicationRoutes = require('./routes/applications');
const openingRoutes = require('./routes/openings');
const interviewerRoutes = require('./routes/interviewers');
const exportRoutes = require('./routes/exports');
const alertRoutes = require('./routes/alerts');
const dashboardRoutes = require('./routes/dashboard');

const app = express();
app.set('trust proxy', 1);
app.use(helmet());
app.use(requestLogger);
app.use(cors({ origin: corsOrigins, exposedHeaders: ['Content-Disposition'] }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  await prisma.$queryRaw`SELECT 1`;
  res.json({ status: 'ok' });
});

app.use('/api/auth', authRoutes);
app.use('/api/applications/bulk', authenticate, bulkRoutes);
app.use('/api/applications', authenticate, applicationRoutes);
app.use('/api/openings', authenticate, openingRoutes);
app.use('/api/interviewers', authenticate, interviewerRoutes);
app.use('/api/exports', authenticate, exportRoutes);
app.use('/api/alerts', authenticate, alertRoutes);
app.use('/api/dashboard', authenticate, dashboardRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;