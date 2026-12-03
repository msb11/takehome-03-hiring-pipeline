import { STAGES } from './stages.js';

export const DEFAULTS = {
  q: '',
  jobOpeningId: '',
  stage: [],
  source: '',
  sort: 'applied',
  order: 'desc',
  archived: 'exclude',
  page: 1,
  pageSize: 20,
};

export const PAGE_SIZES = [10, 20, 50, 100];

export const SORTS = [
  { value: 'applied', label: 'Applied date' },
  { value: 'stage', label: 'Stage' },
  { value: 'updated', label: 'Last updated' },
];

export const ARCHIVED_MODES = [
  { value: 'exclude', label: 'Hide archived' },
  { value: 'include', label: 'Include archived' },
  { value: 'only', label: 'Archived only' },
];

export const SOURCE_SUGGESTIONS = [
  'LinkedIn',
  'Referral',
  'Careers page',
  'Job board',
  'Agency',
  'Cold outreach',
  'Career fair',
];

const VALID_SORTS = new Set(['applied', 'stage', 'updated']);
const VALID_ORDERS = new Set(['asc', 'desc']);
const VALID_ARCHIVED = new Set(['exclude', 'include', 'only']);

function normalizeStages(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : String(raw).split(',');
  const picked = new Set(list.map((s) => String(s).trim()).filter((s) => STAGES.includes(s)));
  return STAGES.filter((s) => picked.has(s));
}

function parsePositiveInt(raw, fallback, min, max) {
  if (raw === null || raw === undefined || raw === '') return fallback;
  const str = String(raw).trim();
  if (!/^\d+$/.test(str)) return fallback;
  const num = Number(str);
  if (!Number.isSafeInteger(num) || num < min || num > max) return fallback;
  return num;
}

export function parseFilters(input) {
  const params =
    input instanceof URLSearchParams ? input : new URLSearchParams(input || '');

  const q = params.get('q') ?? DEFAULTS.q;
  const jobOpeningId = (params.get('jobOpeningId') ?? '').trim();
  const stage = normalizeStages(params.get('stage'));
  const source = (params.get('source') ?? '').trim();

  const rawSort = params.get('sort');
  const sort = VALID_SORTS.has(rawSort) ? rawSort : DEFAULTS.sort;

  const rawOrder = params.get('order');
  const order = VALID_ORDERS.has(rawOrder) ? rawOrder : DEFAULTS.order;

  const rawArchived = params.get('archived');
  const archived = VALID_ARCHIVED.has(rawArchived) ? rawArchived : DEFAULTS.archived;

  const page = parsePositiveInt(params.get('page'), DEFAULTS.page, 1, 1000000);
  const rawPageSize = parsePositiveInt(params.get('pageSize'), DEFAULTS.pageSize, 1, 100);
  const pageSize = PAGE_SIZES.includes(rawPageSize) ? rawPageSize : DEFAULTS.pageSize;

  return { q, jobOpeningId, stage, source, sort, order, archived, page, pageSize };
}

export function toSearchParams(filters) {
  const f = { ...DEFAULTS, ...filters };
  const params = new URLSearchParams();

  if (f.q && f.q.trim()) params.set('q', f.q);
  if (f.jobOpeningId) params.set('jobOpeningId', f.jobOpeningId);

  const stages = normalizeStages(f.stage);
  if (stages.length > 0) params.set('stage', stages.join(','));

  if (f.source && f.source.trim()) params.set('source', f.source.trim());
  if (f.sort !== DEFAULTS.sort) params.set('sort', f.sort);
  if (f.order !== DEFAULTS.order) params.set('order', f.order);
  if (f.archived !== DEFAULTS.archived) params.set('archived', f.archived);
  if (f.page > 1) params.set('page', String(f.page));
  if (f.pageSize !== DEFAULTS.pageSize) params.set('pageSize', String(f.pageSize));

  return params;
}

export function toApiQuery(filters) {
  const f = { ...DEFAULTS, ...filters };
  const stages = normalizeStages(f.stage);
  const nonDefaultSort = f.sort !== DEFAULTS.sort || f.order !== DEFAULTS.order;

  return {
    q: f.q && f.q.trim() ? f.q.trim() : undefined,
    jobOpeningId: f.jobOpeningId || undefined,
    stage: stages.length > 0 ? stages.join(',') : undefined,
    source: f.source && f.source.trim() ? f.source.trim() : undefined,
    sort: nonDefaultSort ? f.sort : undefined,
    order: nonDefaultSort ? f.order : undefined,
    archived: f.archived === 'include' || f.archived === 'only' ? f.archived : undefined,
    page: f.page > 1 ? f.page : undefined,
    pageSize: f.pageSize !== DEFAULTS.pageSize ? f.pageSize : undefined,
  };
}