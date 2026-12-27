import { describe, expect, it } from 'vitest';
import { AppError, ErrorCode } from '../../shared/index.js';
import { assertLineAllowed } from './ticket-type.rules.js';

const NOW = new Date('2027-01-15T12:00:00Z');
const HOUR_MS = 60 * 60 * 1000;
const hoursFromNow = (hours: number) => new Date(NOW.getTime() + hours * HOUR_MS);

/** On sale since yesterday until tomorrow, at most 4 per order. */
const onSale = {
  salesStart: hoursFromNow(-24),
  salesEnd: hoursFromNow(24),
  perOrderLimit: 4,
};

/** Runs the check and returns the AppError it threw, or undefined if it passed. */
const appErrorOf = (check: () => void) => {
  try {
    check();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  return undefined;
};

describe('assertLineAllowed', () => {
  it('passes for a ticket type on sale, up to its limit', () => {
    expect(appErrorOf(() => assertLineAllowed(onSale, 1, 'items.0', NOW))).toBeUndefined();
    expect(appErrorOf(() => assertLineAllowed(onSale, 4, 'items.0', NOW))).toBeUndefined();
  });

  describe('sales window (BR-4)', () => {
    it('refuses a ticket type whose sales have not started', () => {
      const ticketType = { ...onSale, salesStart: hoursFromNow(1) };

      const error = appErrorOf(() => assertLineAllowed(ticketType, 1, 'items.0', NOW));

      expect(error?.code).toBe(ErrorCode.SALES_NOT_OPEN);
      expect(error?.details).toEqual([
        { field: 'items.0.ticketTypeId', message: expect.any(String) },
      ]);
    });

    it('allows a ticket type from the moment its sales start', () => {
      const ticketType = { ...onSale, salesStart: NOW };

      expect(appErrorOf(() => assertLineAllowed(ticketType, 1, 'items.0', NOW))).toBeUndefined();
    });

    it.each([
      ['at the moment they end', 0],
      ['after they have ended', -1],
    ] as const)('refuses a ticket type %s', (_label, hours) => {
      const ticketType = { ...onSale, salesEnd: hoursFromNow(hours) };

      const error = appErrorOf(() => assertLineAllowed(ticketType, 1, 'items.0', NOW));

      expect(error?.code).toBe(ErrorCode.SALES_CLOSED);
      expect(error?.details).toEqual([
        { field: 'items.0.ticketTypeId', message: expect.any(String) },
      ]);
    });
  });

  describe('per-order limit (BR-3)', () => {
    it('refuses a quantity above the limit, saying what the limit is', () => {
      const error = appErrorOf(() => assertLineAllowed(onSale, 5, 'items.0', NOW));

      expect(error?.code).toBe(ErrorCode.PER_ORDER_LIMIT_EXCEEDED);
      expect(error?.details).toEqual([
        { field: 'items.0.quantity', message: expect.any(String), context: { limit: 4 } },
      ]);
    });
  });

  it('points its error at the line it was given', () => {
    const error = appErrorOf(() => assertLineAllowed(onSale, 5, 'items.2', NOW));

    expect(error?.details?.[0]?.field).toBe('items.2.quantity');
  });

  it('reports the sales window before the limit when both fail', () => {
    const ticketType = { ...onSale, salesStart: hoursFromNow(1) };

    const error = appErrorOf(() => assertLineAllowed(ticketType, 99, 'items.0', NOW));

    expect(error?.code).toBe(ErrorCode.SALES_NOT_OPEN);
  });
});
