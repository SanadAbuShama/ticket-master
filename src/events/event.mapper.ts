import type { EventResponse, EventSummary } from './dto/index.js';
import { effectiveEventStatus } from './event.status.js';
import type { EventRow, EventRowWithOrganizer } from './event.types.js';

export type ImageUrlBuilder = (publicId: string) => string;

const toEventFields = (event: EventRow, imageUrl: ImageUrlBuilder) => ({
  id: event.id,
  name: event.name,
  description: event.description,
  venue: event.venue,
  city: event.city,
  timezone: event.timezone,
  currency: event.currency,
  startDate: event.startDate.toISOString(),
  endDate: event.endDate.toISOString(),
  status: effectiveEventStatus(event),
  images: event.images.map((publicId) => ({ id: publicId, url: imageUrl(publicId) })),
});

export const toEventResponse = (
  event: EventRowWithOrganizer,
  imageUrl: ImageUrlBuilder,
): EventResponse => ({
  ...toEventFields(event, imageUrl),
  organizer: {
    id: event.organizer.id,
    name: event.organizer.name,
  },
  createdAt: event.createdAt.toISOString(),
});

export const toEventSummary = (event: EventRow, imageUrl: ImageUrlBuilder): EventSummary => ({
  ...toEventFields(event, imageUrl),
  createdAt: event.createdAt.toISOString(),
});
