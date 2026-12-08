import type { EventStatus, InternalEvent } from './event.types.js';

export const effectiveStatus = (event: InternalEvent, now = new Date()): EventStatus =>
  event.status === 'published' && event.endDate <= now ? 'ended' : event.status;
