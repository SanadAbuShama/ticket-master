import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { orderItems, orders, ticketTypes, users } from '../src/database/index.js';
import { TicketTypesRepository } from '../src/events/index.js';
import { OrdersService } from '../src/orders/index.js';
import { AppError, ErrorCode } from '../src/shared/index.js';
import { daysAgo } from './dates.js';
import { addTicketType, createEvent, createTestApp, signUp } from './helpers.js';

const BUYERS = 200;
const SEATS = 10;

/** The error code each rejected call failed with; anything that isn't an AppError shows as-is. */
const failureCodes = (results: PromiseSettledResult<unknown>[]) =>
  results
    .filter((result): result is PromiseRejectedResult => result.status === 'rejected')
    .map(({ reason }) => (reason instanceof AppError ? reason.code : String(reason)));

const succeeded = (results: PromiseSettledResult<unknown>[]) =>
  results.filter((result) => result.status === 'fulfilled').length;

// Each run sets up 200 buyers and races 200 transactions: allow more than the default 5 seconds.
const RACE = { repeats: 20, timeout: 30_000 };

describe('Reserving under concurrency (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;
  let ordersService: OrdersService;

  // ── Helpers ────────────────────────────────────────────────────────────────

  /**
   * A published event with free ticket types on sale now, one per capacity given.
   * Set up inside each test, so every repeat starts from an empty database.
   */
  const setUpEvent = async (...capacities: number[]) => {
    await db.execute(sql`TRUNCATE users CASCADE`);
    const { cookie } = await signUp(app, {
      name: 'Omar',
      email: 'omar@mail.com',
      role: 'organizer',
    });

    const event = await createEvent(app, cookie);
    const ticketTypeIds: string[] = [];
    for (const [index, capacity] of capacities.entries()) {
      const ticketType = await addTicketType(app, event.id, cookie, {
        title: `Tier ${index + 1}`,
        price: 0,
        capacity,
        perOrderLimit: 1,
      });
      ticketTypeIds.push(ticketType.id);
    }

    await request(app.getHttpServer())
      .post(`/api/v1/events/${event.id}/publish`)
      .set('Cookie', cookie)
      .expect(200);
    for (const id of ticketTypeIds) {
      await db
        .update(ticketTypes)
        .set({ salesStart: daysAgo(1) })
        .where(eq(ticketTypes.id, id));
    }

    return { eventId: event.id, ticketTypeIds };
  };

  /**
   * Inserts buyers straight into the database. Signing up through the API would hash a
   * password for each one, which is slow and not what this test is about. Nobody signs in
   * as these users, so the hash is never checked.
   */
  const insertBuyers = (count: number) =>
    db
      .insert(users)
      .values(
        Array.from({ length: count }, (_, index) => ({
          name: `Buyer ${index + 1}`,
          email: `buyer${index + 1}@mail.com`,
          passwordHash: 'not-a-real-hash',
          roles: ['attendee' as const],
        })),
      )
      .returning();

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(getDrizzleToken());
    ordersService = app.get(OrdersService);
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── Tests ──────────────────────────────────────────────────────────────────

  it(`gives exactly ${SEATS} of ${BUYERS} simultaneous buyers a seat (BR-1)`, RACE, async () => {
    const { eventId, ticketTypeIds } = await setUpEvent(SEATS);
    const [ticketTypeId] = ticketTypeIds;
    const buyers = await insertBuyers(BUYERS);

    // Start every reservation before awaiting any of them.
    const results = await Promise.allSettled(
      buyers.map((buyer) =>
        ordersService.reserve(eventId, buyer, {
          items: [{ ticketTypeId: ticketTypeId!, quantity: 1 }],
        }),
      ),
    );

    // 1. Exactly SEATS succeeded; every other call was a clean SOLD_OUT (no deadlock, no timeout).
    expect(succeeded(results)).toBe(SEATS);
    expect(failureCodes(results)).toEqual(Array(BUYERS - SEATS).fill(ErrorCode.SOLD_OUT));

    // 2. The database agrees: SEATS order lines, all in pending orders, one ticket each.
    const lines = await db
      .select({ quantity: orderItems.quantity, status: orders.status })
      .from(orderItems)
      .innerJoin(orders, eq(orders.id, orderItems.orderId))
      .where(eq(orderItems.ticketTypeId, ticketTypeId!));
    expect(lines).toHaveLength(SEATS);
    expect(lines.every((line) => line.quantity === 1 && line.status === 'pending_payment')).toBe(
      true,
    );

    // 3. A fresh read says nothing is left.
    const availability = await app.get(TicketTypesRepository).countAvailability([ticketTypeId!]);
    expect(availability.get(ticketTypeId!)?.available).toBe(0);
  });

  it(
    'never deadlocks when orders lock the same ticket types in different orders',
    RACE,
    async () => {
      const { eventId, ticketTypeIds } = await setUpEvent(SEATS, SEATS);
      const [firstId, secondId] = ticketTypeIds;
      const buyers = await insertBuyers(BUYERS);

      // Half the buyers list the ticket types one way round, half the other way.
      const results = await Promise.allSettled(
        buyers.map((buyer, index) => {
          const ids = index % 2 === 0 ? [firstId!, secondId!] : [secondId!, firstId!];
          return ordersService.reserve(eventId, buyer, {
            items: ids.map((ticketTypeId) => ({ ticketTypeId, quantity: 1 })),
          });
        }),
      );

      // Every order needs one of each, so exactly SEATS succeed. A deadlock would show up
      // here as a different error.
      expect(succeeded(results)).toBe(SEATS);
      expect(failureCodes(results)).toEqual(Array(BUYERS - SEATS).fill(ErrorCode.SOLD_OUT));
    },
  );
});
