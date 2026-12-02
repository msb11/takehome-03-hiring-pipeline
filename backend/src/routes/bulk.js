const express = require('express');
const { requireRole } = require('../middleware/auth');
const { parseBulkRequest } = require('../services/bulkinput');
const { bulkTransition } = require('../services/bulk');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.post('/advance', async (req, res) => {
  const input = parseBulkRequest(req.body, { allowReason: false });
  res.json(await bulkTransition({ action: 'ADVANCE', ...input, actor: req.user }));
});

router.post('/reject', async (req, res) => {
  const input = parseBulkRequest(req.body, { allowReason: true });
  res.json(await bulkTransition({ action: 'REJECT', ...input, actor: req.user }));
});

module.exports = router;