const express = require('express');
const { requireRole } = require('../middleware/auth');
const { exportPipeline } = require('../services/exports');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.get('/pipeline.csv', async (req, res) => {
  const { filename, body } = await exportPipeline({ user: req.user });
  res.set({
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Cache-Control': 'no-store',
  });
  res.send(`\uFEFF${body}`);
});

module.exports = router;