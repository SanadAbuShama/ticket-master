import { describe, expect, it } from 'vitest';
import { canTransition, type EventStatus } from './event.status.js';
import { EVENT_STATUS } from './events.constants.js';

// The only status changes a person can make. Everything else must be refused.
const ALLOWED: ReadonlyArray<[EventStatus, EventStatus]> = [
  ['draft', 'published'],
  ['published', 'cancelled'],
];

const isAllowed = (from: EventStatus, to: EventStatus) =>
  ALLOWED.some(([allowedFrom, allowedTo]) => allowedFrom === from && allowedTo === to);

const allPairs = EVENT_STATUS.flatMap((from) => EVENT_STATUS.map((to) => [from, to] as const));

describe('canTransition', () => {
  it.each(allPairs)('%s → %s', (from, to) => {
    expect(canTransition(from, to)).toBe(isAllowed(from, to));
  });
});
