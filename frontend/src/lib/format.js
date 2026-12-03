const MS_PER_DAY = 86400000;

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

const utcWeekFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

function toMillis(input) {
  if (input instanceof Date) return input.getTime();
  if (typeof input === 'number') return input;
  return Date.parse(input);
}

export function formatDate(iso) {
  const ms = toMillis(iso);
  if (Number.isNaN(ms)) return '-';
  return dateFormatter.format(new Date(ms));
}

export function formatDateTime(iso) {
  const ms = toMillis(iso);
  if (Number.isNaN(ms)) return '-';
  return dateTimeFormatter.format(new Date(ms));
}

export function daysSince(iso, now = Date.now()) {
  const then = toMillis(iso);
  const current = toMillis(now);
  if (Number.isNaN(then) || Number.isNaN(current)) return 0;
  return Math.max(0, Math.floor((current - then) / MS_PER_DAY));
}

export function relativeTime(iso, now = Date.now()) {
  const then = toMillis(iso);
  const current = toMillis(now);
  if (Number.isNaN(then) || Number.isNaN(current)) return '-';

  const diffSec = Math.floor((current - then) / 1000);
  if (diffSec < 60) return 'just now';

  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;

  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;

  return formatDate(iso);
}

export function pluralize(n, one, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function formatWeekStart(ymd) {
  if (typeof ymd !== 'string') return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) return ymd;
  const utcDate = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return utcWeekFormatter.format(utcDate);
}