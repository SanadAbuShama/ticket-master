import type { OrderResponse } from './dto/index.js';
import type { OrderDetails } from './order.types.js';

export function toOrderResponse({ order, event, items }: OrderDetails): OrderResponse {
  return {
    id: order.id,
    status: order.status,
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
    tickets: [],
  };
}
