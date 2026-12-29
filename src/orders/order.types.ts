import type { orderItems, orders } from '../database/index.js';
import type { EventRowWithOrganizer } from '../events/index.js';
import type { TicketRowWithTitle } from '../events/tickets/ticket.types.js';

export type OrderRow = typeof orders.$inferSelect;
export type OrderItemRow = typeof orderItems.$inferSelect;

export interface CreateOrderInput {
  eventId: string;
  userId: string;
  buyerEmail: string;
  buyerName: string;
  currency: OrderRow['currency'];
  totalAmount: number;
  items: { ticketTypeId: string; quantity: number; unitPrice: number }[];
}

export interface CreatedOrder {
  order: OrderRow;
  items: OrderItemRow[];
}

export type OrderItemRowWithTitle = OrderItemRow & {
  title: string;
};

export interface OrderDetails {
  order: OrderRow;
  event: EventRowWithOrganizer;
  items: OrderItemRowWithTitle[];
  tickets: TicketRowWithTitle[];
}
