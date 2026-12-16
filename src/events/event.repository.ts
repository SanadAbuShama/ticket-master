import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { users } from '../database/schema/users.js';
import { and, desc, eq } from 'drizzle-orm';
import { events } from '../database/schema/index.js';
import type { CreateEventInput, EditEventInput, EventRow, InternalEvent } from './event.types.js';
import type { EventStatus } from './event.status.js';
import { toLimitOffset } from '../common/pagination/utils.js';
import type { PageResult, PaginationQuery } from '../common/pagination/pagination.types.js';

@Injectable()
export class EventsRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async create(
    organizerId: string,
    { name, city, timezone, venue, startDate, endDate, description, currency }: CreateEventInput,
  ): Promise<InternalEvent> {
    const [createdEventRow] = await this.db
      .insert(events)
      .values({
        name,
        city,
        createdBy: organizerId,
        startDate,
        currency,
        endDate,
        timezone,
        venue,
        description,
      })
      .returning({ id: events.id });

    if (!createdEventRow) {
      throw new Error('Insert returned no row');
    }

    // Find by id handles the organizer join on the event
    const createdEvent = await this.findById(createdEventRow.id);

    if (!createdEvent) {
      throw new Error('Event not found right after insert');
    }

    return createdEvent;
  }

  async edit(
    eventId: string,
    { name, city, timezone, venue, startDate, endDate, description }: EditEventInput,
  ): Promise<InternalEvent> {
    const [updatedEventRow] = await this.db
      .update(events)
      .set({
        name,
        city,
        startDate,
        endDate,
        timezone,
        venue,
        description,
      })
      .where(eq(events.id, eventId))
      .returning({ id: events.id });

    if (!updatedEventRow) {
      throw new Error('Update returned no row');
    }

    const updatedEvent = await this.findById(updatedEventRow.id);

    if (!updatedEvent) {
      throw new Error('Event not found right after update');
    }

    return updatedEvent;
  }

  async changeStatus(
    eventId: string,
    from: EventStatus,
    to: EventStatus,
  ): Promise<InternalEvent | null> {
    const [updatedEventRow] = await this.db
      .update(events)
      .set({
        status: to,
      })
      .where(and(eq(events.id, eventId), eq(events.status, from)))
      .returning({ id: events.id });

    if (!updatedEventRow) return null;

    const updatedEvent = await this.findById(updatedEventRow.id);

    if (!updatedEvent) {
      throw new Error('Event not found right after update');
    }

    return updatedEvent;
  }

  async listByOrganizer(
    organizerId: string,
    pagination: PaginationQuery,
  ): Promise<PageResult<EventRow>> {
    const { limit, offset } = toLimitOffset(pagination);

    const mine = eq(events.createdBy, organizerId);

    const [eventsRows, total] = await Promise.all([
      this.db
        .select()
        .from(events)
        .where(mine)
        .orderBy(desc(events.createdAt), desc(events.id))
        .limit(limit)
        .offset(offset),
      this.db.$count(events, mine),
    ]);

    return { items: eventsRows, total };
  }

  async findById(id: string): Promise<InternalEvent | null> {
    const [eventRow] = await this.db
      .select({
        event: events,
        organizer: {
          id: users.id,
          name: users.name,
        },
      })
      .from(events)
      .innerJoin(users, eq(events.createdBy, users.id))
      .where(eq(events.id, id));

    return eventRow
      ? {
          ...eventRow.event,
          organizer: eventRow.organizer,
        }
      : null;
  }
}
