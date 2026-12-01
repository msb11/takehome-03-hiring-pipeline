const express = require('express');
const { requireRole } = require('../middleware/auth');
const { transitionApplication } = require('../services/transitions');
const {
  parseCreateApplication, parseUpdateApplication, parseApplicationListQuery,
} = require('../services/applicationInput');
const applications = require('../services/applications');

const router = express.Router();
const recruiterOnly = requireRole('RECRUITER');

router.get('/', async (req, res) => {
  res.json(await applications.listApplications({ user: req.user, filters: parseApplicationListQuery(req.query) }));
});

router.get('/:id', async (req, res) => {
  res.json(await applications.getApplicationDetail({ id: req.params.id, user: req.user }));
});

router.post('/', recruiterOnly, async (req, res) => {
  const result = await applications.createApplication({ input: parseCreateApplication(req.body), actor: req.user });
  res.status(201).json(result);
});

router.patch('/:id', recruiterOnly, async (req, res) => {
  res.json(await applications.updateApplication({ id: req.params.id, data: parseUpdateApplication(req.body) }));
});

const transition = (buildRequest) => async (req, res) => {
  const application = await transitionApplication({
    applicationId: req.params.id,
    request: buildRequest(req),
    actorId: req.user.id,
  });
  res.json({ application });
};

router.post('/:id/move', recruiterOnly, transition((req) => ({ type: 'MOVE', toStage: req.body?.toStage })));
router.post('/:id/advance', recruiterOnly, transition(() => ({ type: 'ADVANCE' })));
router.post('/:id/reject', recruiterOnly, transition((req) => ({ type: 'REJECT', reason: req.body?.reason })));
router.post('/:id/reinstate', recruiterOnly, transition(() => ({ type: 'REINSTATE' })));

module.exports = router;