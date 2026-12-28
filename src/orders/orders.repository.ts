import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq, lte, sql } from 'drizzle-orm';
import { orderItems, orders } from '../database/index.js';
import type { Executor, Transaction } from '../database/index.js';
import { AppError, ErrorCode, isUniqueViolation } from '../shared/index.js';
import type { CreatedOrder, CreateOrderInput } from './order.types.js';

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
}
