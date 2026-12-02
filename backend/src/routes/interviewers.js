const express = require('express');
const { requireRole } = require('../middleware/auth');
const { parseInterviewerListQuery } = require('../services/panelInput');
const { listAssignableInterviewers } = require('../services/panel');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.get('/', async (req, res) => {
  res.json(await listAssignableInterviewers(parseInterviewerListQuery(req.query)));
});

module.exports = router;