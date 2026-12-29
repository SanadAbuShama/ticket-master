import type { OrderResponse } from './dto/index.js';
import { effectiveOrderStatus } from './order.status.js';
import type { OrderDetails } from './order.types.js';

export function toOrderResponse({ order, event, items, tickets }: OrderDetails): OrderResponse {
  return {
    id: order.id,
    status: effectiveOrderStatus(order),
    event: {
      id: event.id,
      name: event.name,
      startDate: event.startDate.toISOString(),
      timezone: event.timezone,
    },
    items: items.map((item) => ({
      ticketTypeId: item.ticketTypeId,
      title: item.title,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      lineTotal: item.quantity * item.unitPrice,
    })),
    total: order.totalAmount,
    currency: order.currency,
    expiresAt: order.expiresAt.toISOString(),
    createdAt: order.createdAt.toISOString(),
    tickets: tickets.map(({ id, code, status, ticketTypeId, title }) => ({
      id,
      title,
      code,
      status,
      ticketTypeId,
    })),
  };
}
