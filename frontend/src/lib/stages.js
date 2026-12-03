import { daysSince } from './format.js';

export const STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED'];

export const PIPELINE_STAGES = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];

export const STAGE_LABELS = {
  APPLIED: 'Applied',
  SCREENING: 'Screening',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  HIRED: 'Hired',
  REJECTED: 'Rejected',
};

export const STAGE_STYLES = {
  APPLIED: {
    badge: 'border-slate-200 bg-slate-100 text-slate-700',
    dot: 'bg-slate-500',
    bar: 'bg-slate-600',
  },
  SCREENING: {
    badge: 'border-blue-200 bg-blue-50 text-blue-700',
    dot: 'bg-blue-500',
    bar: 'bg-blue-600',
  },
  INTERVIEW: {
    badge: 'border-violet-200 bg-violet-50 text-violet-700',
    dot: 'bg-violet-500',
    bar: 'bg-violet-600',
  },
  OFFER: {
    badge: 'border-amber-200 bg-amber-50 text-amber-800',
    dot: 'bg-amber-500',
    bar: 'bg-amber-500',
  },
  HIRED: {
    badge: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-600',
  },
  REJECTED: {
    badge: 'border-rose-200 bg-rose-50 text-rose-700',
    dot: 'bg-rose-500',
    bar: 'bg-rose-600',
  },
};

export function nextStage(stage) {
  const index = PIPELINE_STAGES.indexOf(stage);
  if (index < 0 || index >= PIPELINE_STAGES.length - 1) return null;
  return PIPELINE_STAGES[index + 1];
}

export function isActiveStage(stage) {
  return stage === 'APPLIED' || stage === 'SCREENING' || stage === 'INTERVIEW' || stage === 'OFFER';
}

export function isStalledHint(row, now = Date.now()) {
  if (!row || !isActiveStage(row.stage)) return false;
  if (row.jobOpening?.archivedAt) return false;
  return daysSince(row.stageEnteredAt, now) > 10;
}