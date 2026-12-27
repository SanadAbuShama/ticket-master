import { z } from 'zod';
import { isoDateTimeString, SUPPORTED_CURRENCIES } from '../../shared/index.js';
import { ORDER_STATUSES, TICKET_STATUSES } from '../../database/index.js';

const orderEventSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  startDate: isoDateTimeString,
  timezone: z.string(),
});

const orderItemResponseSchema = z.object({
  ticketTypeId: z.uuid(),
  title: z.string(),
  quantity: z.int(),
  unitPrice: z.int(),
  lineTotal: z.int(),
});

export const ticketResponseSchema = z.object({
  id: z.uuid(),
  code: z.string(),
  ticketTypeId: z.uuid(),
  title: z.string(),
  status: z.enum(TICKET_STATUSES),
});

export const orderResponseSchema = z.object({
  id: z.uuid(),
  status: z.enum(ORDER_STATUSES),
  event: orderEventSchema,
  items: z.array(orderItemResponseSchema),
  total: z.int(),
  currency: z.enum(SUPPORTED_CURRENCIES),
  expiresAt: isoDateTimeString,
  createdAt: isoDateTimeString,
  tickets: z.array(ticketResponseSchema),
});

export type OrderResponse = z.infer<typeof orderResponseSchema>;
