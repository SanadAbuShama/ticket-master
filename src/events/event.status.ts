import type { EVENT_STATUS } from './event.constants.js';
import type { InternalEvent } from './event.types.js';

export type EventStatus = (typeof EVENT_STATUS)[number];

export const effectiveStatus = (event: InternalEvent, now = new Date()): EventStatus =>
  event.status === 'published' && event.endDate <= now ? 'ended' : event.status;
