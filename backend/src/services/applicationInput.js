const { ALL_STAGES } = require('../domain/pipeline');
const {
  fail, assertObject, rejectUnknown, requiredString, optionalString, email, enumValue,
  queryString, queryList, pagination,
} = require('../lib/validate');
const SORTS = { applied: 'createdAt', stage: 'stage', updated: 'updatedAt' };
const ARCHIVED_MODES = ['exclude', 'include', 'only'];

const CREATE_FIELDS = ['jobOpeningId', 'candidateName', 'candidateEmail', 'source', 'notes'];
const UPDATE_FIELDS = ['candidateName', 'candidateEmail', 'source', 'notes'];

function parseCreateApplication(body) {
  assertObject(body);
  rejectUnknown(body, CREATE_FIELDS);
  return {
    jobOpeningId: requiredString(body, 'jobOpeningId', { max: 100 }),
    candidateName: requiredString(body, 'candidateName', { max: 200 }),
    candidateEmail: email(body, 'candidateEmail'),
    source: requiredString(body, 'source', { max: 100 }),
    notes: optionalString(body, 'notes', { max: 5000 }) ?? null,
  };
}

function parseUpdateApplication(body) {
  assertObject(body);
  for (const field of ['stage', 'rejectedFromStage', 'stageEnteredAt']) {
    if (field in body) {
      throw fail('Stage cannot be edited here. Use the move, advance, reject or reinstate endpoints.', field);
    }
  }
  if ('jobOpeningId' in body) {
    throw fail('An application belongs to one opening and cannot be moved to another.', 'jobOpeningId');
  }
  rejectUnknown(body, UPDATE_FIELDS);

  const data = {};
  if ('candidateName' in body) data.candidateName = requiredString(body, 'candidateName', { max: 200 });
  if ('candidateEmail' in body) data.candidateEmail = email(body, 'candidateEmail');
  if ('source' in body) data.source = requiredString(body, 'source', { max: 100 });
  if ('notes' in body) {
    const notes = optionalString(body, 'notes', { max: 5000 });
    if (notes !== undefined) data.notes = notes;
  }
  if (Object.keys(data).length === 0) throw fail('Provide at least one field to update');
  return data;
}

function parseApplicationListQuery(query, { defaultArchived = 'exclude' } = {}) {
  const stages = queryList(query, 'stage').map((s) => enumValue(s.toUpperCase(), ALL_STAGES, 'stage'));
  const sort = (queryString(query, 'sort') || 'applied').toLowerCase();
  const order = (queryString(query, 'order') || 'desc').toLowerCase();
  const archived = (queryString(query, 'archived') || defaultArchived).toLowerCase();
  return {
    q: queryString(query, 'q', { max: 100 }),
    jobOpeningId: queryString(query, 'jobOpeningId', { max: 100 }),
    source: queryString(query, 'source', { max: 100 }),
    stages,
    sort: enumValue(sort, Object.keys(SORTS), 'sort'),
    order: enumValue(order, ['asc', 'desc'], 'order'),
    archived: enumValue(archived, ARCHIVED_MODES, 'archived'),
    ...pagination(query),
  };
}

module.exports = { SORTS, parseCreateApplication, parseUpdateApplication, parseApplicationListQuery };