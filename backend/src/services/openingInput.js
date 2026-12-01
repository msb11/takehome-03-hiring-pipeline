const {
  fail, assertObject, rejectUnknown, requiredString, enumValue, queryString,
} = require('../lib/validate');

const OPENING_STATUSES = ['OPEN', 'CLOSED'];
const ARCHIVED_MODES = ['exclude', 'include', 'only'];
const FIELDS = ['title', 'department', 'description', 'status'];

function parseCreateOpening(body) {
  assertObject(body);
  rejectUnknown(body, FIELDS);
  return {
    title: requiredString(body, 'title', { max: 200 }),
    department: requiredString(body, 'department', { max: 100 }),
    description: requiredString(body, 'description', { max: 10000 }),
    status: body.status === undefined ? 'OPEN' : enumValue(body.status, OPENING_STATUSES, 'status'),
  };
}

function parseUpdateOpening(body) {
  assertObject(body);
  if ('archivedAt' in body) {
    throw fail('Use the archive and restore endpoints to change archive state', 'archivedAt');
  }
  rejectUnknown(body, FIELDS);
  const data = {};
  if ('title' in body) data.title = requiredString(body, 'title', { max: 200 });
  if ('department' in body) data.department = requiredString(body, 'department', { max: 100 });
  if ('description' in body) data.description = requiredString(body, 'description', { max: 10000 });
  if ('status' in body) data.status = enumValue(body.status, OPENING_STATUSES, 'status');
  if (Object.keys(data).length === 0) throw fail('Provide at least one field to update');
  return data;
}

function parseOpeningListQuery(query) {
  const archived = (queryString(query, 'archived') || 'exclude').toLowerCase();
  const status = queryString(query, 'status');
  return {
    archived: enumValue(archived, ARCHIVED_MODES, 'archived'),
    status: status === undefined ? undefined : enumValue(status.toUpperCase(), OPENING_STATUSES, 'status'),
  };
}

module.exports = { OPENING_STATUSES, ARCHIVED_MODES, parseCreateOpening, parseUpdateOpening, parseOpeningListQuery };