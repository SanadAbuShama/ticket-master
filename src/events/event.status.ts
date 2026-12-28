import type { EVENT_STATUS } from './events.constants.js';
import type { EventRow } from './event.types.js';

export type EventStatus = (typeof EVENT_STATUS)[number];

export const effectiveEventStatus = (
  event: Pick<EventRow, 'status' | 'endDate'>,
  now = new Date(),
): EventStatus => (event.status === 'published' && event.endDate <= now ? 'ended' : event.status);

const ALLOWED_TRANSITIONS: Record<EventStatus, readonly EventStatus[]> = {
  draft: ['published'],
  published: ['cancelled'],
  cancelled: [],
  ended: [],
};

export const canTransition = (from: EventStatus, to: EventStatus) =>
  ALLOWED_TRANSITIONS[from].includes(to);
