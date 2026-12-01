const express = require('express');
const { requireRole } = require('../middleware/auth');
const { transitionApplication } = require('../services/transitions');

// `authenticate` is applied where this router is mounted (app.js).
// Only recruiters may move candidates; interviewers get 403 from the server.
const router = express.Router();
const recruiterOnly = requireRole('RECRUITER');

const transition = (buildRequest) => async (req, res) => {
  const application = await transitionApplication({
    applicationId: req.params.id,
    request: buildRequest(req),
    actorId: req.user.id,
  });
  res.json({ application });
};

// Explicit target: lets a client attempt a skip, which the server then refuses with a reason.
router.post('/:id/move', recruiterOnly, transition((req) => ({ type: 'MOVE', toStage: req.body?.toStage })));
router.post('/:id/advance', recruiterOnly, transition(() => ({ type: 'ADVANCE' })));
router.post('/:id/reject', recruiterOnly, transition((req) => ({ type: 'REJECT', reason: req.body?.reason })));
router.post('/:id/reinstate', recruiterOnly, transition(() => ({ type: 'REINSTATE' })));

module.exports = router;