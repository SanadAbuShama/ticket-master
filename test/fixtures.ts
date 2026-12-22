import type { z } from 'zod';
import type { createEventRequestSchema } from '../src/events/index.js';
import { daysFromNow } from './helpers.js';

type CreateEventBody = z.input<typeof createEventRequestSchema>;

export const validEvent = (overrides: Record<string, unknown> = {}) => ({
  ...({
    name: 'Palestine Tech Summit',
    description: 'A day of talks and workshops.',
    venue: 'Ramallah Cultural Palace',
    city: 'Ramallah',
    timezone: 'Asia/Hebron',
    startDate: daysFromNow(30).toISOString(),
    endDate: daysFromNow(31).toISOString(),
    currency: 'ILS',
  } satisfies CreateEventBody),
  ...overrides,
});

export const validTicketType = (overrides: Record<string, unknown> = {}) => ({
  title: 'General admission',
  price: 5000,
  capacity: 200,
  perOrderLimit: 6,
  salesStart: daysFromNow(1).toISOString(),
  salesEnd: daysFromNow(29).toISOString(),
  ...overrides,
});
