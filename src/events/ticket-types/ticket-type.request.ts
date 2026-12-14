import { z } from 'zod';
import { isoDateTimeInput } from '../../common/schemas/date.schema.js';
import { TICKET_TYPE_STATUS } from './constants.js';
import {
  PER_ORDER_LIMIT_MESSAGE,
  perOrderLimitWithinCapacity,
  SALES_END_AFTER_START_MESSAGE,
  salesEndAfterStart,
} from './ticket-types.rules.js';

const endAfterStartError = { message: SALES_END_AFTER_START_MESSAGE, path: ['salesEnd'] };
const perOrderLimitMaxError = {
  message: PER_ORDER_LIMIT_MESSAGE,
  path: ['perOrderLimit'],
};

const ticketTypesFields = z.object({
  title: z.string().trim().min(1).max(200),
  price: z.int().min(0).max(100_000_000),
  status: z.enum(TICKET_TYPE_STATUS),
  capacity: z.int().min(1).max(100_000_000),
  perOrderLimit: z.int().min(1).max(100_000_000),
  salesStart: isoDateTimeInput.refine((date) => date > new Date(), {
    message: 'Must be in the future.',
  }),
  salesEnd: isoDateTimeInput,
});

export const createTicketTypeRequestSchema = ticketTypesFields
  .extend({ status: z.enum(TICKET_TYPE_STATUS).default('visible') })
  .refine(salesEndAfterStart, endAfterStartError)
  .refine(perOrderLimitWithinCapacity, perOrderLimitMaxError);

export const editTicketTypeRequestSchema = ticketTypesFields
  .partial()
  .refine((body) => Object.values(body).some((value) => value !== undefined), {
    message: 'Send at least one field to change.',
  })
  .refine(salesEndAfterStart, endAfterStartError)
  .refine(perOrderLimitWithinCapacity, perOrderLimitMaxError);

export type CreateTicketTypeRequest = z.infer<typeof createTicketTypeRequestSchema>;

export type EditTicketTypeRequest = z.infer<typeof editTicketTypeRequestSchema>;

export const ticketTypeParamsSchema = z.object({ eventId: z.uuid(), ticketTypeId: z.uuid() });

export type TicketTypeParams = z.infer<typeof ticketTypeParamsSchema>;

export const eventTicketTypeParamsSchema = z.object({ eventId: z.uuid() });

export type EventTicketTypeParams = z.infer<typeof eventTicketTypeParamsSchema>;
