import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, and, max, asc } from 'drizzle-orm';
import type {
  CreateTicketTypeInput,
  EditTicketTypeInput,
  TicketTypeRow,
} from './ticket-type.types.js';
import { ticketTypes } from '../../database/schema/ticketTypes.js';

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

    if (!createdTicketTypeRow) {
      throw new Error('Insert returned no row');
    }

    return createdTicketTypeRow;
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

    if (!updatedTicketTypeRow) {
      throw new Error('Update returned no row');
    }

    return updatedTicketTypeRow;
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
}
