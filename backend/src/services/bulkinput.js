const { fail, assertObject, rejectUnknown, optionalString } = require('../lib/validate');
const { BULK_MAX_IDS } = require('../domain/bulk');

function parseBulkRequest(body, { allowReason = false } = {}) {
  assertObject(body);
  if (!allowReason && 'reason' in body) {
    throw fail('reason is only supported when rejecting', 'reason');
  }
  rejectUnknown(body, allowReason ? ['ids', 'reason'] : ['ids']);

  if (!Array.isArray(body.ids)) {
    throw fail('ids must be an array', 'ids');
  }
  if (body.ids.length === 0) {
    throw fail('ids must contain at least 1 id', 'ids');
  }
  if (body.ids.length > BULK_MAX_IDS) {
    throw fail(`ids may contain at most ${BULK_MAX_IDS} ids`, 'ids');
  }

  const seen = new Set();
  const ids = [];
  let duplicatesIgnored = 0;

  for (const raw of body.ids) {
    if (typeof raw !== 'string') {
      throw fail('Each id in ids must be a non-empty string', 'ids');
    }
    const trimmed = raw.trim();
    if (trimmed === '') {
      throw fail('Each id in ids must be a non-empty string', 'ids');
    }
    if (trimmed.length > 100) {
      throw fail('Each id in ids must be at most 100 characters', 'ids');
    }
    if (seen.has(trimmed)) {
      duplicatesIgnored += 1;
    } else {
      seen.add(trimmed);
      ids.push(trimmed);
    }
  }

  const rawReason = allowReason ? optionalString(body, 'reason', { max: 1000 }) : undefined;
  return { ids, duplicatesIgnored, reason: rawReason ?? undefined };
}

module.exports = { parseBulkRequest };