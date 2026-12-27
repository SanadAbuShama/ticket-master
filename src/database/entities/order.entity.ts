import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  pgEnum,
  snakeCase,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';
import { events } from './event.entity.js';
import { users } from './user.entity.js';
import { currencies } from './enums.js';

export const ORDER_STATUSES = [
  'pending_payment',
  'paid',
  'expired',
  'refunded',
  'cancelled',
] as const;

export const orderStatus = pgEnum('order_status', ORDER_STATUSES);

export const orders = snakeCase.table(
  'orders',
  {
    id: uuid().primaryKey().defaultRandom(),
    status: orderStatus().notNull().default('pending_payment'),
    eventId: uuid()
      .notNull()
      .references(() => events.id, { onDelete: 'restrict' }),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    paidAt: timestamp({ withTimezone: true }),
    cancelledAt: timestamp({ withTimezone: true }),
    totalAmount: integer().notNull(),
    currency: currencies().notNull(),
    userId: uuid().references(() => users.id, { onDelete: 'restrict' }),
    accessTokenHash: varchar().unique(),
    buyerName: varchar().notNull(),
    buyerEmail: varchar().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  },
  (table) => [
    check('chk_orders_total_non_negative', sql`${table.totalAmount} >= 0`),
    check(
      'chk_orders_buyer_email_lowercase',
      sql`${table.buyerEmail} = lower(${table.buyerEmail})`,
    ),
    uniqueIndex('uq_orders_one_pending_per_buyer')
      .on(table.eventId, table.buyerEmail)
      .where(sql`${table.status} = 'pending_payment'`),
    index('idx_orders_event_id').on(table.eventId),
    index('idx_orders_status_expires_at').on(table.status, table.expiresAt),
    index('idx_orders_user_id_created_at').on(table.userId, table.createdAt),
  ],
);
