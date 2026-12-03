import { describe, expect, it } from 'vitest';
import { daysSince, formatWeekStart, pluralize, relativeTime } from './format.js';
import { isStalledHint, nextStage, PIPELINE_STAGES, STAGE_LABELS, STAGES } from './stages.js';

const DAY_MS = 86400000;

describe('stages and formatting helpers', () => {
  it('defines stage order, labels, and nextStage progression', () => {
    expect(STAGES).toEqual(['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED', 'REJECTED']);
    expect(PIPELINE_STAGES).toEqual(['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED']);
    expect(STAGE_LABELS.OFFER).toBe('Offer');

    expect(nextStage('APPLIED')).toBe('SCREENING');
    expect(nextStage('SCREENING')).toBe('INTERVIEW');
    expect(nextStage('INTERVIEW')).toBe('OFFER');
    expect(nextStage('OFFER')).toBe('HIRED');
    expect(nextStage('HIRED')).toBeNull();
    expect(nextStage('REJECTED')).toBeNull();
  });

  it('computes daysSince with floor and minimum 0', () => {
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    expect(daysSince(new Date(now - 12 * DAY_MS).toISOString(), now)).toBe(12);
    expect(daysSince(new Date(now - 11.9 * DAY_MS).toISOString(), now)).toBe(11);
    expect(daysSince(new Date(now + 2 * DAY_MS).toISOString(), now)).toBe(0);
  });

  it('formats relativeTime boundaries cleanly with injectable now', () => {
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    expect(relativeTime(new Date(now - 20 * 1000).toISOString(), now)).toBe('just now');
    expect(relativeTime(new Date(now - 5 * 60 * 1000).toISOString(), now)).toBe('5m ago');
    expect(relativeTime(new Date(now - 3 * 3600 * 1000).toISOString(), now)).toBe('3h ago');
    expect(relativeTime(new Date(now - 4 * DAY_MS).toISOString(), now)).toBe('4d ago');
  });

  it('pluralizes and formats UTC weekStart labels deterministically', () => {
    expect(pluralize(1, 'candidate')).toBe('1 candidate');
    expect(pluralize(4, 'candidate')).toBe('4 candidates');
    expect(formatWeekStart('2026-11-30')).toBe('Nov 30');
    expect(formatWeekStart('2026-01-05')).toBe('Jan 5');
  });

  it('evaluates isStalledHint strictly above 10 days for active non-archived applications', () => {
    const now = Date.UTC(2026, 11, 15, 12, 0, 0);
    const elevenDaysAgo = new Date(now - 11 * DAY_MS).toISOString();
    const tenDaysAgo = new Date(now - 10 * DAY_MS).toISOString();

    expect(
      isStalledHint(
        { stage: 'INTERVIEW', stageEnteredAt: elevenDaysAgo, jobOpening: { archivedAt: null } },
        now,
      ),
    ).toBe(true);
    expect(
      isStalledHint(
        { stage: 'INTERVIEW', stageEnteredAt: tenDaysAgo, jobOpening: { archivedAt: null } },
        now,
      ),
    ).toBe(false);
    expect(
      isStalledHint(
        { stage: 'HIRED', stageEnteredAt: elevenDaysAgo, jobOpening: { archivedAt: null } },
        now,
      ),
    ).toBe(false);
    expect(
      isStalledHint(
        { stage: 'REJECTED', stageEnteredAt: elevenDaysAgo, jobOpening: { archivedAt: null } },
        now,
      ),
    ).toBe(false);
    expect(
      isStalledHint(
        {
          stage: 'OFFER',
          stageEnteredAt: elevenDaysAgo,
          jobOpening: { archivedAt: '2026-12-01T00:00:00.000Z' },
        },
        now,
      ),
    ).toBe(false);
  });
});