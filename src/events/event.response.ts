import { z } from 'zod';
import { EVENT_STATUS } from './event.constants.js';
import { isoDateTimeString } from '../common/schemas/date.schema.js';
import { SUPPORTED_CURRENCIES } from '../common/enums/currencies.js';

export const organizerSchema = z.object({
  id: z.uuid(),
  name: z.string(),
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
  organizer: organizerSchema,
  createdAt: isoDateTimeString,
});

export type EventResponse = z.infer<typeof eventResponseSchema>;
