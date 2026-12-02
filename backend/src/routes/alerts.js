const express = require('express');
const { requireRole } = require('../middleware/auth');
const { listAlerts, countAlerts, dismissAlert } = require('../services/alerts');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await listAlerts());
});

router.get('/count', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await countAlerts());
});

router.post('/:applicationId/dismiss', async (req, res) => {
  res.json(await dismissAlert({ applicationId: req.params.applicationId, actor: req.user }));
});

module.exports = router;