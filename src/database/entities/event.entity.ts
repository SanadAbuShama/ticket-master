import { sql } from 'drizzle-orm';
import { check, pgEnum, text, timestamp, uuid, varchar, snakeCase } from 'drizzle-orm/pg-core';
import { users } from './user.entity.js';
import { EVENT_STATUS } from '../../events/events.constants.js';
import { SUPPORTED_CURRENCIES } from '../../shared/constants/index.js';

export const eventStatus = pgEnum('event_status', EVENT_STATUS);
export const eventCurrency = pgEnum('event_currency', SUPPORTED_CURRENCIES);

export const events = snakeCase.table(
  'events',
  {
    id: uuid().primaryKey().defaultRandom(),
    name: varchar().notNull(),
    images: varchar().array().notNull().default([]),
    venue: varchar().notNull(),
    description: text(),
    city: varchar().notNull(),
    timezone: varchar('timezone').notNull(),
    currency: eventCurrency().notNull().default('ILS'),
    createdBy: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    status: eventStatus().notNull().default('draft'),
    startDate: timestamp({ withTimezone: true }).notNull(),
    endDate: timestamp({ withTimezone: true }).notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  },
  (table) => [check('chk_events_end_after_start', sql`${table.endDate} > ${table.startDate}`)],
);
