import { events } from '../database/schema/index.js';
import type { EventRow } from './event.request.js';

export type CreateEventInput = Pick<
  typeof events.$inferInsert,
  'name' | 'description' | 'venue' | 'city' | 'timezone' | 'startDate' | 'endDate'
>;

export type InternalEvent = EventRow & {
  organizer: { id: string; name: string };
};
