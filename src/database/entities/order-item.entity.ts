import { sql } from 'drizzle-orm';
import { char, check, integer, snakeCase, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { ticketTypes } from './ticket-type.entity.js';
import { orders } from './order.entity.js';

export const orderItems = snakeCase.table(
  'order_items',
  {
    id: uuid().primaryKey().defaultRandom(),
    orderId: uuid()
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    price: integer().notNull(),
    currency: char({ length: 3 }).notNull(),
    ticketTypeId: uuid()
      .notNull()
      .references(() => ticketTypes.id, { onDelete: 'restrict' }),
    quantity: integer().notNull(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).$onUpdate(() => new Date()),
  },
  (table) => [
    check('chk_order_items_quantity_greater_than_zero', sql`${table.quantity} > 0`),
    check('chk_order_items_price_not_negative', sql`${table.price} >= 0`),
    uniqueIndex('uq_order_items_order_id_ticket_type_id').on(table.orderId, table.ticketTypeId),
  ],
);
