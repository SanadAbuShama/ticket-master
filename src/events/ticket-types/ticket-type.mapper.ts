import type { TicketTypeResponse } from './ticket-type.response.js';
import type { TicketTypeRow } from './ticket-type.types.js';

export const toTicketTypeResponse = (ticketType: TicketTypeRow): TicketTypeResponse => ({
  id: ticketType.id,
  title: ticketType.title,
  capacity: ticketType.capacity,
  eventId: ticketType.eventId,
  perOrderLimit: ticketType.perOrderLimit,
  price: ticketType.price,
  salesStart: ticketType.salesStart.toISOString(),
  salesEnd: ticketType.salesEnd.toISOString(),
  status: ticketType.status,
  createdAt: ticketType.createdAt.toISOString(),
});
