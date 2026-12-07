import type { EventResponse } from './event.response.js';
import type { EventStatus, InternalEvent } from './event.types.js';

export const effectiveStatus = (event: InternalEvent, now = new Date()): EventStatus =>
  event.status === 'published' && event.endDate <= now ? 'ended' : event.status;

export const toEventResponse = (event: InternalEvent): EventResponse => ({
  id: event.id,
  name: event.name,
  description: event.description,
  venue: event.venue,
  city: event.city,
  timezone: event.timezone,
  startDate: event.startDate.toISOString(),
  endDate: event.endDate.toISOString(),
  status: effectiveStatus(event),
  organizer: {
    id: event.organizer.id,
    name: event.organizer.name,
  },
  createdAt: event.createdAt.toISOString(),
});
