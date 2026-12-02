const { fail, assertObject, rejectUnknown, requiredString, queryString } = require('../lib/validate');

function parseAssignInterviewer(body) {
  assertObject(body);
  rejectUnknown(body, ['userId']);
  return {
    userId: requiredString(body, 'userId', { max: 100 }),
  };
}

function parseFeedback(body) {
  assertObject(body);
  rejectUnknown(body, ['text']);
  return {
    text: requiredString(body, 'text', { max: 5000 }),
  };
}

function parseInterviewerListQuery(query) {
  const raw = queryString(query, 'includeInactive');
  if (raw === undefined) return { includeInactive: false };
  const normalized = raw.toLowerCase();
  if (normalized === 'true') return { includeInactive: true };
  if (normalized === 'false') return { includeInactive: false };
  throw fail('includeInactive must be true or false', 'includeInactive');
}

module.exports = { parseAssignInterviewer, parseFeedback, parseInterviewerListQuery };