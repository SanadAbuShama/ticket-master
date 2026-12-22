import { z } from 'zod';
import { EVENT_STATUS } from '../events.constants.js';
import {
  isoDateTimeString,
  SUPPORTED_CURRENCIES,
  paginatedResponseOf,
} from '../../shared/index.js';

export const organizerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
});

export const imagesSchema = z.object({
  id: z.string(),
  url: z.url(),
});

export const eventResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  venue: z.string(),
  city: z.string(),
  timezone: z.string(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  startDate: isoDateTimeString,
  endDate: isoDateTimeString,
  status: z.enum(EVENT_STATUS),
  images: z.array(imagesSchema),
  organizer: organizerSchema,
  createdAt: isoDateTimeString,
});

export type EventResponse = z.infer<typeof eventResponseSchema>;

export const eventSummarySchema = eventResponseSchema.omit({ organizer: true });
export type EventSummary = z.infer<typeof eventSummarySchema>;

export const eventSummaryPageSchema = paginatedResponseOf(eventSummarySchema);
export type EventSummaryPage = z.infer<typeof eventSummaryPageSchema>;
