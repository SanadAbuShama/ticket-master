import { describe, expect, it } from 'vitest';
import { effectiveOrderStatus } from './order.status.js';

const NOW = new Date('2027-01-15T12:00:00Z');
const MINUTE_MS = 60 * 1000;
const minutesFromNow = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE_MS);

describe('effectiveOrderStatus', () => {
  describe('a pending order', () => {
    it('stays pending while its hold has time left', () => {
      const order = { status: 'pending_payment', expiresAt: minutesFromNow(5) } as const;

      expect(effectiveOrderStatus(order, NOW)).toBe('pending_payment');
    });

    it('counts as expired the moment its hold ends', () => {
      const order = { status: 'pending_payment', expiresAt: NOW } as const;

      expect(effectiveOrderStatus(order, NOW)).toBe('expired');
    });

    it('counts as expired once its hold has ended, even before the cleanup job marks it', () => {
      const order = { status: 'pending_payment', expiresAt: minutesFromNow(-5) } as const;

      expect(effectiveOrderStatus(order, NOW)).toBe('expired');
    });
  });

  it.each(['paid', 'cancelled', 'refunded', 'expired'] as const)(
    'keeps a %s order as it is, whatever its expiry time',
    (status) => {
      const order = { status, expiresAt: minutesFromNow(-5) };

      expect(effectiveOrderStatus(order, NOW)).toBe(status);
    },
  );
});
