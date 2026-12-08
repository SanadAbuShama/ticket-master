import { events } from '../database/schema/index.js';
import type { EVENT_STATUS } from './event.constants.js';

export type EventRow = typeof events.$inferSelect;

export type CreateEventInput = Pick<
  typeof events.$inferInsert,
  'name' | 'description' | 'venue' | 'city' | 'timezone' | 'startDate' | 'endDate'
>;

export type EditEventInput = Partial<CreateEventInput>;

export type InternalEvent = EventRow & {
  organizer: { id: string; name: string };
};

export type EventStatus = (typeof EVENT_STATUS)[number];
