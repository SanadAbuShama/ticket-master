import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, and, max, asc, type AnyColumn, type SQL, sql, gt, inArray } from 'drizzle-orm';
import { requireRow } from '../../shared/index.js';
import type {
  CreateTicketTypeInput,
  EditTicketTypeInput,
  TicketTypeRow,
} from './ticket-type.types.js';
import { orderItems, orders, ticketTypes, type Executor } from '../../database/index.js';
import { availableOf, type TicketTypeAvailability } from './ticket-type.availability.js';

const sumWhere = (column: AnyColumn, condition: SQL | undefined) =>
  sql<number>`coalesce(sum(${column}) filter (where ${condition}), 0)::int`;

@Injectable()
export class TicketTypesRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async create(
    eventId: string,
    { title, capacity, price, salesStart, salesEnd, perOrderLimit, status }: CreateTicketTypeInput,
  ): Promise<TicketTypeRow> {
    const [createdTicketTypeRow] = await this.db
      .insert(ticketTypes)
      .values({
        title,
        capacity,
        price,
        eventId,
        salesEnd,
        salesStart,
        perOrderLimit,
        status,
      })
      .returning();

    return requireRow(createdTicketTypeRow, 'Insert returned no row');
  }

  async edit(
    eventId: string,
    ticketTypeId: string,
    { title, capacity, price, salesStart, salesEnd, perOrderLimit, status }: EditTicketTypeInput,
  ): Promise<TicketTypeRow> {
    const [updatedTicketTypeRow] = await this.db
      .update(ticketTypes)
      .set({
        title,
        capacity,
        price,
        salesStart,
        salesEnd,
        perOrderLimit,
        status,
      })
      .where(and(eq(ticketTypes.id, ticketTypeId), eq(ticketTypes.eventId, eventId)))
      .returning();

    return requireRow(updatedTicketTypeRow, 'Update returned no row');
  }

  async findLatestSalesEnd(eventId: string): Promise<Date | null> {
    const [row] = await this.db
      .select({ latest: max(ticketTypes.salesEnd) })
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, eventId));

    return row?.latest ?? null;
  }

  async findByEventId(eventId: string): Promise<TicketTypeRow[]> {
    return this.db
      .select()
      .from(ticketTypes)
      .where(eq(ticketTypes.eventId, eventId))
      .orderBy(asc(ticketTypes.createdAt));
  }

  async hasVisibleTicketTypes(eventId: string): Promise<boolean> {
    const [row] = await this.db
      .select()
      .from(ticketTypes)
      .where(and(eq(ticketTypes.eventId, eventId), eq(ticketTypes.status, 'visible')))
      .limit(1);

    return !!row;
  }

  async findById(eventId: string, id: string): Promise<TicketTypeRow | null> {
    const [ticketTypeRow] = await this.db
      .select()
      .from(ticketTypes)
      .where(and(eq(ticketTypes.id, id), eq(ticketTypes.eventId, eventId)));

    return ticketTypeRow ?? null;
  }

  async countAvailability(
    ticketTypeIds: readonly string[],
    executor: Executor = this.db,
  ): Promise<Map<string, TicketTypeAvailability>> {
    if (ticketTypeIds.length === 0) {
      return new Map();
    }

    const sold = sumWhere(orderItems.quantity, eq(orders.status, 'paid'));
    const held = sumWhere(
      orderItems.quantity,
      and(eq(orders.status, 'pending_payment'), gt(orders.expiresAt, sql`now()`)),
    );

    const rows = await executor
      .select({
        ticketTypeId: ticketTypes.id,
        capacity: ticketTypes.capacity,
        sold,
        held,
      })
      .from(ticketTypes)
      .leftJoin(orderItems, eq(orderItems.ticketTypeId, ticketTypes.id))
      .leftJoin(orders, eq(orders.id, orderItems.orderId))
      .where(inArray(ticketTypes.id, [...ticketTypeIds]))
      .groupBy(ticketTypes.id);

    return new Map(rows.map((row) => [row.ticketTypeId, { ...row, available: availableOf(row) }]));
  }

  async lockForOrder(
    eventId: string,
    ticketTypeIds: readonly string[],
    executor: Executor,
  ): Promise<TicketTypeRow[]> {
    return executor
      .select()
      .from(ticketTypes)
      .where(and(eq(ticketTypes.eventId, eventId), inArray(ticketTypes.id, [...ticketTypeIds])))
      .orderBy(ticketTypes.id)
      .for('update');
  }
}
