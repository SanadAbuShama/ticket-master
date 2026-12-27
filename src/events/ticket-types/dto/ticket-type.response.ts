import { z } from 'zod';
import { isoDateTimeString } from '../../../shared/index.js';
import { TICKET_TYPE_STATUS } from '../../../database/index.js';

export const ticketTypeResponseSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  price: z.int(),
  capacity: z.int(),
  status: z.enum(TICKET_TYPE_STATUS),
  eventId: z.uuid(),
  salesStart: isoDateTimeString,
  salesEnd: isoDateTimeString,
  perOrderLimit: z.int(),
  createdAt: isoDateTimeString,
});

export type TicketTypeResponse = z.infer<typeof ticketTypeResponseSchema>;
