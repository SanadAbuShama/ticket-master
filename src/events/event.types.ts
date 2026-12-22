import { events } from '../database/schema/index.js';

export type EventRow = typeof events.$inferSelect;

export type CreateEventInput = Pick<
  typeof events.$inferInsert,
  | 'name'
  | 'description'
  | 'venue'
  | 'city'
  | 'timezone'
  | 'startDate'
  | 'endDate'
  | 'currency'
  | 'status'
>;

export type EditEventInput = Partial<CreateEventInput> & Pick<typeof events.$inferInsert, 'images'>;

export type InternalEvent = EventRow & {
  organizer: { id: string; name: string };
};
