import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { users } from '../database/schema/users.js';
import { and, asc, desc, eq, exists, gt, gte, ilike, lte, SQL, sql } from 'drizzle-orm';
import { events, ticketTypes } from '../database/schema/index.js';
import type { CreateEventInput, EditEventInput, EventRow, InternalEvent } from './event.types.js';
import type { EventStatus } from './event.status.js';
import { toLimitOffset } from '../common/pagination/utils.js';
import type { PageResult, PaginationQuery } from '../common/pagination/pagination.types.js';
import type { DiscoverEventsQuery } from './event.query.js';
import { escapeLike } from '../common/database/utils.js';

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
    { name, city, timezone, venue, startDate, endDate, description, images }: EditEventInput,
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
        images,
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

  async discover(query: DiscoverEventsQuery): Promise<PageResult<EventRow>> {
    const { q, city, from, to, currency, minPrice, maxPrice, sort } = query;
    const { limit, offset } = toLimitOffset(query);
    const now = new Date();

    const hasPriceFilter = minPrice !== undefined || maxPrice !== undefined;

    const where = and(
      eq(events.status, 'published'),
      gt(events.startDate, now),

      q ? ilike(events.name, `%${escapeLike(q)}%`) : undefined,
      city ? sql`lower(${events.city}) = lower(${city})` : undefined,
      from ? gte(events.startDate, from) : undefined,
      to ? lte(events.startDate, to) : undefined,
      currency ? eq(events.currency, currency) : undefined,

      hasPriceFilter
        ? exists(
            this.db
              .select({ one: sql`1` })
              .from(ticketTypes)
              .where(
                and(
                  eq(ticketTypes.eventId, events.id),
                  eq(ticketTypes.status, 'visible'),
                  minPrice !== undefined ? gte(ticketTypes.price, minPrice) : undefined,
                  maxPrice !== undefined ? lte(ticketTypes.price, maxPrice) : undefined,
                ),
              ),
          )
        : undefined,
    );

    const orderBy: SQL[] =
      sort === 'createdAt'
        ? [desc(events.createdAt), desc(events.id)]
        : [asc(events.startDate), asc(events.id)];

    const [items, total] = await Promise.all([
      this.db
        .select()
        .from(events)
        .where(where)
        .orderBy(...orderBy)
        .limit(limit)
        .offset(offset),
      this.db.$count(events, where),
    ]);

    return { items, total };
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
