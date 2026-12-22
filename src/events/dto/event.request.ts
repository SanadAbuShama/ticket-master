import { z } from 'zod';
import {
  AT_LEAST_ONE_FIELD_ERROR,
  futureDateTimeInput,
  hasAtLeastOneField,
  isoDateTimeInput,
  SUPPORTED_CURRENCIES,
} from '../../shared/index.js';
import { END_AFTER_START_MESSAGE, endAfterStart } from '../event.rules.js';

const MAX_EVENT_IMAGES = 10;

const imagesField = z
  .array(z.string().trim().min(1).max(255))
  .max(MAX_EVENT_IMAGES)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'Must not contain duplicates.' });

const endAfterStartError = { message: END_AFTER_START_MESSAGE, path: ['endDate'] };

const eventFieldsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  city: z.string().trim().min(1).max(200),
  currency: z.enum(SUPPORTED_CURRENCIES),
  timezone: z.string().refine((value) => Intl.supportedValuesOf('timeZone').includes(value), {
    message: 'Must be a valid IANA time zone, like Asia/Hebron.',
  }),
  startDate: futureDateTimeInput,
  endDate: isoDateTimeInput,
});

export const createEventRequestSchema = eventFieldsSchema.refine(endAfterStart, endAfterStartError);

export const editEventRequestSchema = eventFieldsSchema
  .omit({ currency: true })
  .extend({ images: imagesField })
  .partial()
  .refine(hasAtLeastOneField, AT_LEAST_ONE_FIELD_ERROR)
  .refine(endAfterStart, endAfterStartError);

export type CreateEventRequest = z.infer<typeof createEventRequestSchema>;

export type EditEventRequest = z.infer<typeof editEventRequestSchema>;

export const eventParamsSchema = z.object({ id: z.uuid() });

export type EventParams = z.infer<typeof eventParamsSchema>;
