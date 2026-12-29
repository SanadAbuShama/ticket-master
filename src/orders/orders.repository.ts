import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq, lte, sql } from 'drizzle-orm';
import { orderItems, orders, tickets, ticketTypes } from '../database/index.js';
import type { Executor, Transaction } from '../database/index.js';
import { AppError, ErrorCode, isUniqueViolation } from '../shared/index.js';
import type {
  CreatedOrder,
  CreateOrderInput,
  OrderItemRowWithTitle,
  OrderRow,
} from './order.types.js';
import {
  type TicketInput,
  type TicketRow,
  type TicketRowWithTitle,
} from '../events/tickets/index.js';

export const HOLD_MINUTES = 10;
const ONE_PENDING_ORDER_PER_BUYER = 'uq_orders_one_pending_per_buyer';

const isOverdueHold = () =>
  and(eq(orders.status, 'pending_payment'), lte(orders.expiresAt, sql`now()`));

@Injectable()
export class OrdersRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  transaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    return this.db.transaction(work);
  }

  async expireBuyerHolds(
    eventId: string,
    buyerEmail: string,
    executor: Executor = this.db,
  ): Promise<void> {
    await executor
      .update(orders)
      .set({ status: 'expired' })
      .where(and(eq(orders.eventId, eventId), eq(orders.buyerEmail, buyerEmail), isOverdueHold()));
  }

  async expireHolds(executor: Executor = this.db): Promise<number> {
    const expired = await executor
      .update(orders)
      .set({ status: 'expired' })
      .where(isOverdueHold())
      .returning({ id: orders.id });

    return expired.length;
  }

  async create(input: CreateOrderInput, executor: Executor = this.db): Promise<CreatedOrder> {
    const { items, ...orderValues } = input;

    const [order] = await executor
      .insert(orders)
      .values({
        ...orderValues,
        status: 'pending_payment',
        expiresAt: sql`now() + make_interval(mins => ${HOLD_MINUTES})`,
      })
      .returning()
      .catch((error: unknown) => {
        if (isUniqueViolation(error, ONE_PENDING_ORDER_PER_BUYER)) {
          throw new AppError(ErrorCode.PENDING_ORDER_EXISTS);
        }
        throw error;
      });

    if (!order) {
      throw new Error('Inserting the order returned no row');
    }

    const insertedItems = await executor
      .insert(orderItems)
      .values(items.map((item) => ({ ...item, orderId: order.id })))
      .returning();

    return { order, items: insertedItems };
  }

  async lockForBuyer(
    orderId: string,
    userId: string,
    executor: Executor,
  ): Promise<OrderRow | null> {
    const [order] = await executor
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, userId)))
      .for('update');

    return order ?? null;
  }

  async markPaid(orderId: string, executor: Executor): Promise<OrderRow> {
    const [order] = await executor
      .update(orders)
      .set({ status: 'paid', paidAt: sql`now()` })
      .where(eq(orders.id, orderId))
      .returning();

    if (!order) {
      throw new Error(`Marking order ${orderId} as paid updated no row`);
    }

    return order;
  }

  async findOrderItems(
    orderId: string,
    executor: Executor = this.db,
  ): Promise<OrderItemRowWithTitle[]> {
    const rows = await executor
      .select({ item: orderItems, title: ticketTypes.title })
      .from(orderItems)
      .innerJoin(ticketTypes, eq(ticketTypes.id, orderItems.ticketTypeId))
      .where(eq(orderItems.orderId, orderId))
      .orderBy(orderItems.id);

    return rows.map(({ item, title }) => ({ ...item, title }));
  }

  async createTickets(ticketsToCreate: TicketInput[], executor: Executor): Promise<TicketRow[]> {
    if (ticketsToCreate.length === 0) return [];
    return await executor.insert(tickets).values(ticketsToCreate).returning();
  }

  async findTickets(orderId: string, executor: Executor = this.db): Promise<TicketRowWithTitle[]> {
    const rows = await executor
      .select({ ticket: tickets, title: ticketTypes.title })
      .from(tickets)
      .innerJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
      .where(eq(tickets.orderId, orderId))
      .orderBy(tickets.id);

    return rows.map(({ ticket, title }) => ({ ...ticket, title }));
  }
}
