const express = require('express');
const { requireRole } = require('../middleware/auth');
const { transitionApplication } = require('../services/transitions');
const {
  parseCreateApplication, parseUpdateApplication, parseApplicationListQuery,
} = require('../services/applicationInput');
const { parseAssignInterviewer, parseFeedback } = require('../services/panelInput');
const applications = require('../services/applications');
const panel = require('../services/panel');
const timeline = require('../services/timeline');

const router = express.Router();
const recruiterOnly = requireRole('RECRUITER');

router.get('/', async (req, res) => {
  const defaultArchived = req.user.role === 'INTERVIEWER' ? 'include' : 'exclude';
  res.json(await applications.listApplications({
    user: req.user,
    filters: parseApplicationListQuery(req.query, { defaultArchived }),
  }));
});

router.get('/sources', async (req, res) => {
  const defaultArchived = req.user.role === 'INTERVIEWER' ? 'include' : 'exclude';
  const query = req.query && req.query.archived !== undefined ? { archived: req.query.archived } : {};
  const { archived } = parseApplicationListQuery(query, { defaultArchived });
  res.json(await applications.listSources({ user: req.user, archived }));
});

router.get('/:id', async (req, res) => {
  res.json(await applications.getApplicationDetail({ id: req.params.id, user: req.user }));
});

router.get('/:id/timeline', async (req, res) => {
  res.json(await timeline.getTimeline({ applicationId: req.params.id, user: req.user }));
});

router.post('/', recruiterOnly, async (req, res) => {
  const result = await applications.createApplication({ input: parseCreateApplication(req.body), actor: req.user });
  res.status(201).json(result);
});

router.patch('/:id', recruiterOnly, async (req, res) => {
  res.json(await applications.updateApplication({ id: req.params.id, data: parseUpdateApplication(req.body) }));
});

router.post('/:id/interviewers', recruiterOnly, async (req, res) => {
  const { userId } = parseAssignInterviewer(req.body);
  res.status(201).json(await panel.assignInterviewer({ applicationId: req.params.id, userId, actor: req.user }));
});

router.delete('/:id/interviewers/:userId', recruiterOnly, async (req, res) => {
  res.json(await panel.removeInterviewer({ applicationId: req.params.id, userId: req.params.userId, actor: req.user }));
});

router.post('/:id/feedback', requireRole('INTERVIEWER'), async (req, res) => {
  const { text } = parseFeedback(req.body);
  res.status(201).json(await timeline.addFeedback({ applicationId: req.params.id, user: req.user, text }));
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