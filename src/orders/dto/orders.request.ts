import { z } from 'zod';

export const MAX_ORDER_LINES = 20;

const orderItemRequestSchema = z.object({
  ticketTypeId: z.uuid(),
  quantity: z.int().min(1),
});

export const createOrderRequestSchema = z.object({
  items: z
    .array(orderItemRequestSchema)
    .min(1)
    .max(MAX_ORDER_LINES)
    .refine((items) => new Set(items.map((item) => item.ticketTypeId)).size === items.length, {
      message: 'Each ticket type can appear only once',
    }),
});

export type CreateOrderRequest = z.infer<typeof createOrderRequestSchema>;

export const eventOrderParamsSchema = z.object({ eventId: z.uuid() });

export type EventOrderParams = z.infer<typeof eventOrderParamsSchema>;
