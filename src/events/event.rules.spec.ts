import { describe, expect, it } from 'vitest';
import { AppError, ErrorCode } from '../shared/index.js';
import { assertEventOnSale } from './event.rules.js';

const NOW = new Date('2027-01-15T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const hoursFromNow = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);

const errorCodeOf = (check: () => void) => {
  try {
    check();
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
  return undefined;
};

describe('assertEventOnSale', () => {
  it('passes for a published event that has not started', () => {
    const event = { status: 'published', startDate: hoursFromNow(24) } as const;

    expect(errorCodeOf(() => assertEventOnSale(event, NOW))).toBeUndefined();
  });

  it.each([
    ['draft', ErrorCode.EVENT_NOT_PUBLISHED],
    ['cancelled', ErrorCode.EVENT_NOT_PUBLISHED],
  ] as const)('refuses a %s event', (status, code) => {
    const event = { status, startDate: hoursFromNow(24) };

    expect(errorCodeOf(() => assertEventOnSale(event, NOW))).toBe(code);
  });

  it.each([
    ['has just started', 0],
    ['started an hour ago', -1],
    ['ended last week', -24 * 7],
  ] as const)('refuses a published event that %s', (_label, hours) => {
    const event = { status: 'published', startDate: hoursFromNow(hours) } as const;

    expect(errorCodeOf(() => assertEventOnSale(event, NOW))).toBe(ErrorCode.EVENT_ALREADY_STARTED);
  });
});
