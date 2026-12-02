const express = require('express');
const { requireRole } = require('../middleware/auth');
const { getDashboard } = require('../services/dashboard');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.get('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(await getDashboard());
});

module.exports = router;