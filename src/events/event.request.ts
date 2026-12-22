import { z } from 'zod';
import { isoDateTimeInput } from '../common/schemas/date.schema.js';
import { SUPPORTED_CURRENCIES } from '../common/enums/currencies.js';

const MAX_EVENT_IMAGES = 10;

const imagesField = z
  .array(z.string().trim().min(1).max(255))
  .max(MAX_EVENT_IMAGES)
  .refine((ids) => new Set(ids).size === ids.length, { message: 'Must not contain duplicates.' });

const endAfterStart = (e: { startDate?: Date; endDate?: Date }) =>
  !e.startDate || !e.endDate || e.endDate > e.startDate;

const endAfterStartError = { message: 'Must be after the start date.', path: ['endDate'] };

const eventFieldsSchema = z.object({
  name: z.string().trim().min(1).max(200),
  venue: z.string().trim().min(1).max(200),
  description: z.string().trim().max(5000).optional(),
  city: z.string().trim().min(1).max(200),
  currency: z.enum(SUPPORTED_CURRENCIES),
  timezone: z.string().refine((value) => Intl.supportedValuesOf('timeZone').includes(value), {
    message: 'Must be a valid IANA time zone, like Asia/Hebron.',
  }),
  startDate: isoDateTimeInput.refine((date) => date > new Date(), {
    message: 'Must be in the future.',
  }),
  endDate: isoDateTimeInput,
});

export const createEventRequestSchema = eventFieldsSchema.refine(endAfterStart, endAfterStartError);

export const editEventRequestSchema = eventFieldsSchema
  .omit({ currency: true })
  .extend({ images: imagesField })
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Send at least one field to change.',
  })
  .refine(endAfterStart, endAfterStartError);

export type CreateEventRequest = z.infer<typeof createEventRequestSchema>;

export type EditEventRequest = z.infer<typeof editEventRequestSchema>;

export const eventParamsSchema = z.object({ id: z.uuid() });

export type EventParams = z.infer<typeof eventParamsSchema>;
