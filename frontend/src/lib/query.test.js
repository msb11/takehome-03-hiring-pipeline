import { describe, expect, it } from 'vitest';
import { DEFAULTS, parseFilters, toApiQuery, toSearchParams } from './query.js';

describe('URL and API query helpers', () => {
  it('round-trips valid filters and omits defaults from search params', () => {
    const defaultParams = toSearchParams(DEFAULTS);
    expect(defaultParams.toString()).toBe('');
    expect(parseFilters(defaultParams)).toEqual(DEFAULTS);

    const custom = {
      q: 'Priya',
      jobOpeningId: 'open-1',
      stage: ['SCREENING', 'OFFER'],
      source: 'LinkedIn',
      sort: 'updated',
      order: 'asc',
      archived: 'include',
      page: 3,
      pageSize: 50,
    };

    const params = toSearchParams(custom);
    expect(params.get('stage')).toBe('SCREENING,OFFER');
    expect(parseFilters(params)).toEqual(custom);
  });

  it('falls back to defaults on invalid URL parameters and normalizes stage order', () => {
    const parsed = parseFilters(
      '?sort=salary&order=random&page=-4&pageSize=999&archived=deleted&stage=REJECTED,INVALID,APPLIED,APPLIED',
    );

    expect(parsed.sort).toBe('applied');
    expect(parsed.order).toBe('desc');
    expect(parsed.page).toBe(1);
    expect(parsed.pageSize).toBe(20);
    expect(parsed.archived).toBe('exclude');
    expect(parsed.stage).toEqual(['APPLIED', 'REJECTED']);
  });

  it('toApiQuery omits empty fields and omits default archived value', () => {
    expect(toApiQuery(DEFAULTS)).toEqual({
      q: undefined,
      jobOpeningId: undefined,
      stage: undefined,
      source: undefined,
      sort: undefined,
      order: undefined,
      archived: undefined,
      page: undefined,
      pageSize: undefined,
    });

    expect(
      toApiQuery({
        ...DEFAULTS,
        q: '  arjun  ',
        stage: ['INTERVIEW'],
        archived: 'only',
        page: 2,
      }),
    ).toEqual({
      q: 'arjun',
      jobOpeningId: undefined,
      stage: 'INTERVIEW',
      source: undefined,
      sort: undefined,
      order: undefined,
      archived: 'only',
      page: 2,
      pageSize: undefined,
    });
  });
});