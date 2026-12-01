/**
 * Small, dependency-free input validation. Every failure is a 400 with code VALIDATION_ERROR
 * and { field } in details, so the frontend can show the message next to the right input.
 */
const { AppError } = require('../errors');

const fail = (message, field) =>
  new AppError(400, 'VALIDATION_ERROR', message, field ? { field } : undefined);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function assertObject(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw fail('A JSON object body is required');
  }
}

// Strict whitelist: unknown fields are an error, not silently ignored.
function rejectUnknown(body, allowed) {
  const extra = Object.keys(body).filter((key) => !allowed.includes(key));
  if (extra.length > 0) {
    throw fail(`Unknown field${extra.length > 1 ? 's' : ''}: ${extra.join(', ')}`, extra[0]);
  }
}

function requiredString(body, field, { max = 255 } = {}) {
  const raw = body[field];
  if (typeof raw !== 'string' || raw.trim() === '') throw fail(`${field} is required`, field);
  const value = raw.trim();
  if (value.length > max) throw fail(`${field} must be at most ${max} characters`, field);
  return value;
}

// absent -> undefined (leave unchanged); null or blank -> null (clear it); string -> trimmed.
function optionalString(body, field, { max = 255 } = {}) {
  if (!(field in body) || body[field] === undefined) return undefined;
  const raw = body[field];
  if (raw === null) return null;
  if (typeof raw !== 'string') throw fail(`${field} must be a string`, field);
  const value = raw.trim();
  if (value.length > max) throw fail(`${field} must be at most ${max} characters`, field);
  return value === '' ? null : value;
}

function email(body, field) {
  const value = requiredString(body, field, { max: 254 }).toLowerCase();
  if (!EMAIL_RE.test(value)) throw fail(`${field} must be a valid email address`, field);
  return value;
}

function enumValue(value, allowed, field) {
  if (!allowed.includes(value)) throw fail(`${field} must be one of: ${allowed.join(', ')}`, field);
  return value;
}

// ---- query-string helpers (Express gives strings, or arrays when a param is repeated)
function queryString(query, name, { max = 200 } = {}) {
  const raw = query[name];
  if (raw === undefined) return undefined;
  if (Array.isArray(raw)) throw fail(`${name} may only be given once`, name);
  const value = String(raw).trim();
  if (value === '') return undefined;
  if (value.length > max) throw fail(`${name} must be at most ${max} characters`, name);
  return value;
}

// "a,b" and "a&x=b" both become ['a','b']
function queryList(query, name) {
  const raw = query[name];
  if (raw === undefined) return [];
  return []
    .concat(raw)
    .flatMap((part) => String(part).split(','))
    .map((part) => part.trim())
    .filter(Boolean);
}

function intParam(query, name, fallback, min, max) {
  const raw = queryString(query, name);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) throw fail(`${name} must be a whole number`, name);
  const value = Number(raw);
  if (value < min || value > max) throw fail(`${name} must be between ${min} and ${max}`, name);
  return value;
}

function pagination(query, { defaultSize = 20, maxSize = 100 } = {}) {
  const page = intParam(query, 'page', 1, 1, 1000000);
  const pageSize = intParam(query, 'pageSize', defaultSize, 1, maxSize);
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

module.exports = {
  fail, assertObject, rejectUnknown, requiredString, optionalString, email, enumValue,
  queryString, queryList, pagination,
};