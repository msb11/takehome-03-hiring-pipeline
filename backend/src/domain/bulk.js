const { AppError } = require('../errors');

const BULK_MAX_IDS = 100;
const BULK_CONCURRENCY = 3;

function toRefusal(err) {
  if (err instanceof AppError) {
    return { code: err.code, reason: err.message };
  }
  return {
    code: 'INTERNAL',
    reason: 'Unexpected error while processing this application',
  };
}

function summarize(action, results, duplicatesIgnored = 0) {
  let succeeded = 0;
  let refused = 0;
  for (const item of results) {
    if (item.status === 'SUCCEEDED') succeeded += 1;
    else refused += 1;
  }
  return {
    action,
    requested: results.length,
    duplicatesIgnored,
    succeeded,
    refused,
    results,
  };
}

module.exports = { BULK_MAX_IDS, BULK_CONCURRENCY, toRefusal, summarize };