import type { ticketTypes } from '../../database/schema/ticketTypes.js';

export type TicketTypeRow = typeof ticketTypes.$inferSelect;

export type CreateTicketTypeInput = Pick<
  typeof ticketTypes.$inferInsert,
  'capacity' | 'perOrderLimit' | 'price' | 'status' | 'salesStart' | 'salesEnd' | 'title'
>;

export type EditTicketTypeInput = Partial<CreateTicketTypeInput>;
