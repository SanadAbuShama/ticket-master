import type { tickets } from '../../database/index.js';

export type TicketRow = typeof tickets.$inferSelect;

export type TicketRowWithTitle = TicketRow & { title: string };

export type TicketInput = typeof tickets.$inferInsert;
