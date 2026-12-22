import type { EventResponse, EventSummary } from './event.response.js';
import { effectiveStatus } from './event.status.js';
import type { EventRow, InternalEvent } from './event.types.js';

export type ImageUrlBuilder = (publicId: string) => string;

export const toEventResponse = (
  event: InternalEvent,
  imageUrl: ImageUrlBuilder,
): EventResponse => ({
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
  images: event.images.map((publicId) => ({ id: publicId, url: imageUrl(publicId) })),
  organizer: {
    id: event.organizer.id,
    name: event.organizer.name,
  },
  createdAt: event.createdAt.toISOString(),
});

export const toEventSummary = (event: EventRow, imageUrl: ImageUrlBuilder): EventSummary => ({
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
  images: event.images.map((publicId) => ({ id: publicId, url: imageUrl(publicId) })),
  createdAt: event.createdAt.toISOString(),
});
