import type { EventResponse, EventSummary } from './event.response.js';
import { effectiveStatus } from './event.status.js';
import type { EventRow, InternalEvent } from './event.types.js';

export const toEventResponse = (event: InternalEvent): EventResponse => ({
  id: event.id,
  name: event.name,
  description: event.description,
  venue: event.venue,
  city: event.city,
  timezone: event.timezone,
  currency: event.currency,
  startDate: event.startDate.toISOString(),
  endDate: event.endDate.toISOString(),
  status: effectiveStatus(event),
  organizer: {
    id: event.organizer.id,
    name: event.organizer.name,
  },
  createdAt: event.createdAt.toISOString(),
});

export const toEventSummary = (event: EventRow): EventSummary => ({
  id: event.id,
  name: event.name,
  description: event.description,
  venue: event.venue,
  city: event.city,
  timezone: event.timezone,
  currency: event.currency,
  startDate: event.startDate.toISOString(),
  endDate: event.endDate.toISOString(),
  status: effectiveStatus(event),
  createdAt: event.createdAt.toISOString(),
});
