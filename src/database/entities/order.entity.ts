import { sql } from 'drizzle-orm';
import { check, index, pgEnum, snakeCase, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';
import { events } from './event.entity.js';
import { users } from './user.entity.js';

export const orderStatus = pgEnum('order_status', [
  'pending_payment',
  'paid',
  'expired',
  'refunded',
  'cancelled',
]);

export const orders = snakeCase.table(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    status: orderStatus().notNull().default('pending_payment'),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    accessTokenHash: varchar().unique(),
    buyerName: varchar().notNull(),
    buyerEmail: varchar().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  },
  (table) => [
    check(
      'chk_orders_buyer_email_lowercase',
      sql`${table.buyerEmail} = lower(${table.buyerEmail})`,
    ),
    index('idx_orders_event_id').on(table.eventId),
  ],
);
