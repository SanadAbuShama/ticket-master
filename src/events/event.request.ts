import { z } from 'zod';
import { events } from '../database/schema/events.js';
import { isoDateTimeInput } from '../common/schemas/date.schem.js';

export type EventRow = typeof events.$inferSelect;

export const createEventRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(200),
    venue: z.string().trim().min(1).max(200),
    description: z.string().trim().max(5000).optional(),
    city: z.string().trim().min(1).max(200),
    timezone: z.string().refine((value) => Intl.supportedValuesOf('timeZone').includes(value), {
      message: 'Must be a valid IANA time zone, like Asia/Hebron.',
    }),
    startDate: isoDateTimeInput.refine((date) => date > new Date(), {
      message: 'Must be in the future.',
    }),
    endDate: isoDateTimeInput,
  })
  .refine((event) => event.endDate > event.startDate, {
    message: 'Must be after the start date.',
    path: ['endDate'],
  });

export type CreateEventRequest = z.infer<typeof createEventRequestSchema>;

export const eventParamsSchema = z.object({ id: z.uuid() });

export type EventParams = z.infer<typeof eventParamsSchema>;
