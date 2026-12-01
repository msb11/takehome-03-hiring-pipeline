const express = require('express');
const { requireRole } = require('../middleware/auth');
const { parseCreateOpening, parseUpdateOpening, parseOpeningListQuery } = require('../services/openingInput');
const { parseApplicationListQuery } = require('../services/applicationInput');
const openings = require('../services/openings');
const { listApplications } = require('../services/applications');

const router = express.Router();
router.use(requireRole('RECRUITER'));

router.get('/', async (req, res) => {
  res.json(await openings.listOpenings(parseOpeningListQuery(req.query)));
});

router.post('/', async (req, res) => {
  const result = await openings.createOpening({ input: parseCreateOpening(req.body), actor: req.user });
  res.status(201).json(result);
});

router.get('/:id', async (req, res) => {
  res.json(await openings.getOpening(req.params.id));
});

router.patch('/:id', async (req, res) => {
  res.json(await openings.updateOpening({ id: req.params.id, data: parseUpdateOpening(req.body) }));
});

router.post('/:id/archive', async (req, res) => {
  res.json(await openings.setArchived(req.params.id, true));
});

router.post('/:id/restore', async (req, res) => {
  res.json(await openings.setArchived(req.params.id, false));
});

router.get('/:id/applications', async (req, res) => {
  await openings.assertOpeningExists(req.params.id);
  const filters = { ...parseApplicationListQuery(req.query), jobOpeningId: req.params.id, archived: 'include' };
  res.json(await listApplications({ user: req.user, filters }));
});

module.exports = router;