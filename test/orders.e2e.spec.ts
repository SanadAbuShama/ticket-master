import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, orders, ticketTypes } from '../src/database/index.js';
import { TicketTypesRepository } from '../src/events/index.js';
import { HOLD_MINUTES } from '../src/orders/orders.repository.js';
import { ErrorCode } from '../src/shared/index.js';
import { daysAgo, daysFromNow, minutesFromNow } from './dates.js';
import {
  addTicketType,
  createEvent,
  createTestApp,
  invalidFields,
  signUp,
  withCookie,
} from './helpers.js';

const MINUTE_MS = 60 * 1000;

/** A request body: `itemsOf([id, 2], [otherId, 1])`. */
const itemsOf = (...lines: [ticketTypeId: string, quantity: number][]) => ({
  items: lines.map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity })),
});

describe('Orders (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;
  let organizerCookie: string[];
  let buyerCookie: string[];

  // ── Helpers ────────────────────────────────────────────────────────────────

  const publish = (eventId: string) =>
    request(app.getHttpServer())
      .post(`/api/v1/events/${eventId}/publish`)
      .set('Cookie', organizerCookie)
      .expect(200);

  /** Puts a ticket type on sale now. The API only accepts a sales start in the future. */
  const openSales = async (ticketTypeId: string) => {
    await db
      .update(ticketTypes)
      .set({ salesStart: daysAgo(1) })
      .where(eq(ticketTypes.id, ticketTypeId));
  };

  /**
   * A published event whose ticket types are all on sale now.
   * By default one free General ticket type with 10 seats; pass overrides for more.
   */
  const createOnSaleEvent = async (
    ...ticketTypeOverrides: Record<string, unknown>[]
  ): Promise<{ event: { id: string; startDate: string }; ticketTypeIds: string[] }> => {
    const event = await createEvent(app, organizerCookie);
    const overrides = ticketTypeOverrides.length > 0 ? ticketTypeOverrides : [{}];

    const ticketTypeIds: string[] = [];
    for (const override of overrides) {
      const values = { title: 'General', price: 0, capacity: 10, ...override };
      const ticketType = await addTicketType(app, event.id, organizerCookie, {
        // The limit can't exceed the capacity: default to the smaller of the two.
        perOrderLimit: Math.min(4, values.capacity),
        ...values,
      });
      ticketTypeIds.push(ticketType.id);
    }

    await publish(event.id);
    for (const id of ticketTypeIds) {
      await openSales(id);
    }

    return { event, ticketTypeIds };
  };

  const reserve = (eventId: string, body: object, cookie?: string[]) =>
    withCookie(request(app.getHttpServer()).post(`/api/v1/events/${eventId}/orders`), cookie).send(
      body,
    );

  const availabilityOf = async (ticketTypeId: string) =>
    (await app.get(TicketTypesRepository).countAvailability([ticketTypeId])).get(ticketTypeId);

  const orderCount = () => db.$count(orders);

  const signUpLina = async () =>
    (await signUp(app, { name: 'Lina', email: 'lina@mail.com' })).cookie;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(getDrizzleToken());
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users CASCADE`);
    ({ cookie: organizerCookie } = await signUp(app, {
      name: 'Omar',
      email: 'omar@mail.com',
      role: 'organizer',
    }));
    ({ cookie: buyerCookie } = await signUp(app));
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── Tests ──────────────────────────────────────────────────────────────────

  describe('POST /api/v1/events/:eventId/orders', () => {
    describe('reserving', () => {
      it('holds the tickets in a pending order that expires in 10 minutes', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        const [generalId] = ticketTypeIds;

        const response = await reserve(event.id, itemsOf([generalId!, 2]), buyerCookie).expect(201);

        expect(response.body).toEqual({
          id: expect.any(String),
          status: 'pending_payment',
          event: {
            id: event.id,
            name: 'Palestine Tech Summit',
            startDate: event.startDate,
            timezone: 'Asia/Hebron',
          },
          items: [
            { ticketTypeId: generalId, title: 'General', quantity: 2, unitPrice: 0, lineTotal: 0 },
          ],
          total: 0,
          currency: 'ILS',
          expiresAt: expect.any(String),
          createdAt: expect.any(String),
          tickets: [],
        });

        const minutesLeft = (Date.parse(response.body.expiresAt) - Date.now()) / MINUTE_MS;
        expect(minutesLeft).toBeGreaterThan(HOLD_MINUTES - 1);
        expect(minutesLeft).toBeLessThanOrEqual(HOLD_MINUTES);

        expect(await availabilityOf(generalId!)).toMatchObject({ held: 2, available: 8 });
      });

      it('copies the current price onto the order, ignoring any price or total sent', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent({ title: 'VIP', price: 5000 });
        const [vipId] = ticketTypeIds;

        const response = await reserve(
          event.id,
          { items: [{ ticketTypeId: vipId, quantity: 2, unitPrice: 1 }], total: 1 },
          buyerCookie,
        ).expect(201);

        expect(response.body.items[0]).toMatchObject({ unitPrice: 5000, lineTotal: 10000 });
        expect(response.body.total).toBe(10000);
      });

      it('holds several ticket types in one order', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent(
          { title: 'General' },
          { title: 'VIP', capacity: 5 },
        );
        const [generalId, vipId] = ticketTypeIds;

        const response = await reserve(
          event.id,
          itemsOf([vipId!, 1], [generalId!, 3]),
          buyerCookie,
        ).expect(201);

        expect(response.body.items).toHaveLength(2);
        expect(await availabilityOf(generalId!)).toMatchObject({ held: 3 });
        expect(await availabilityOf(vipId!)).toMatchObject({ held: 1 });
      });
    });

    describe('availability (BR-1)', () => {
      it("refuses more than is left after other buyers' holds with SOLD_OUT, holding nothing", async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent({ capacity: 3 });
        const [generalId] = ticketTypeIds;
        await reserve(event.id, itemsOf([generalId!, 2]), await signUpLina()).expect(201);

        const response = await reserve(event.id, itemsOf([generalId!, 2]), buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.SOLD_OUT);
        expect(response.body.error.details).toEqual([
          { field: 'items.0.quantity', message: expect.any(String), context: { available: 1 } },
        ]);
        expect(await orderCount()).toBe(1); // only Lina's
      });

      it('holds all of the ticket types or none of them', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent(
          { title: 'General' },
          { title: 'VIP', capacity: 2 },
        );
        const [generalId, vipId] = ticketTypeIds;
        await reserve(event.id, itemsOf([vipId!, 1]), await signUpLina()).expect(201);

        const response = await reserve(
          event.id,
          itemsOf([generalId!, 2], [vipId!, 2]),
          buyerCookie,
        ).expect(409);

        expect(invalidFields(response.body)).toEqual(['items.1.quantity']);
        expect(await availabilityOf(generalId!)).toMatchObject({ held: 0, available: 10 });
        expect(await orderCount()).toBe(1); // only Lina's
      });
    });

    describe('ticket type rules (BR-3, BR-4)', () => {
      it('refuses more than the per-order limit with a 400, never trimming the order', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent({ perOrderLimit: 4 });

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 5]),
          buyerCookie,
        ).expect(400);

        expect(response.body.error.code).toBe(ErrorCode.PER_ORDER_LIMIT_EXCEEDED);
        expect(response.body.error.details).toEqual([
          { field: 'items.0.quantity', message: expect.any(String), context: { limit: 4 } },
        ]);
        expect(await orderCount()).toBe(0);
      });

      it('refuses a ticket type whose sales have not started', async () => {
        const event = await createEvent(app, organizerCookie);
        const ticketType = await addTicketType(app, event.id, organizerCookie, { price: 0 });
        await publish(event.id);
        // Not opened: the fixture's sales start tomorrow.

        const response = await reserve(event.id, itemsOf([ticketType.id, 1]), buyerCookie).expect(
          409,
        );

        expect(response.body.error.code).toBe(ErrorCode.SALES_NOT_OPEN);
        expect(invalidFields(response.body)).toEqual(['items.0.ticketTypeId']);
      });

      it('refuses a ticket type whose sales have ended', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        await db
          .update(ticketTypes)
          .set({ salesStart: daysAgo(2), salesEnd: daysAgo(1) })
          .where(eq(ticketTypes.id, ticketTypeIds[0]!));

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 1]),
          buyerCookie,
        ).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.SALES_CLOSED);
      });

      it('hides a hidden ticket type with a 404', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent(
          { title: 'General' },
          { title: 'Staff', status: 'hidden' },
        );

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[1]!, 1]),
          buyerCookie,
        ).expect(404);

        expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
      });

      it("refuses another event's ticket type with a 404", async () => {
        const { event } = await createOnSaleEvent();
        const { ticketTypeIds: otherEventIds } = await createOnSaleEvent();

        const response = await reserve(
          event.id,
          itemsOf([otherEventIds[0]!, 1]),
          buyerCookie,
        ).expect(404);

        expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
        expect(await orderCount()).toBe(0);
      });
    });

    describe('the event', () => {
      it("hides another organizer's draft with a 404", async () => {
        const event = await createEvent(app, organizerCookie);
        const ticketType = await addTicketType(app, event.id, organizerCookie);

        const response = await reserve(event.id, itemsOf([ticketType.id, 1]), buyerCookie).expect(
          404,
        );

        expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
      });

      it('refuses to sell tickets for its own draft to the organizer', async () => {
        const event = await createEvent(app, organizerCookie);
        const ticketType = await addTicketType(app, event.id, organizerCookie);

        const response = await reserve(
          event.id,
          itemsOf([ticketType.id, 1]),
          organizerCookie,
        ).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_PUBLISHED);
      });

      it('refuses a cancelled event', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        await db.update(events).set({ status: 'cancelled' }).where(eq(events.id, event.id));

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 1]),
          buyerCookie,
        ).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_PUBLISHED);
      });

      it('refuses an event that has started', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        await db
          .update(events)
          .set({ startDate: daysAgo(1), endDate: daysFromNow(1) })
          .where(eq(events.id, event.id));

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 1]),
          buyerCookie,
        ).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.EVENT_ALREADY_STARTED);
      });
    });

    describe('one pending order per buyer and event', () => {
      it('refuses a second hold for the same event with PENDING_ORDER_EXISTS', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        await reserve(event.id, itemsOf([ticketTypeIds[0]!, 1]), buyerCookie).expect(201);

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 1]),
          buyerCookie,
        ).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.PENDING_ORDER_EXISTS);
        expect(await orderCount()).toBe(1);
      });

      it('lets the buyer reserve again once their hold has expired', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();
        const first = await reserve(event.id, itemsOf([ticketTypeIds[0]!, 1]), buyerCookie).expect(
          201,
        );
        await db
          .update(orders)
          .set({ expiresAt: minutesFromNow(-1) })
          .where(eq(orders.id, first.body.id));

        await reserve(event.id, itemsOf([ticketTypeIds[0]!, 1]), buyerCookie).expect(201);

        const [old] = await db.select().from(orders).where(eq(orders.id, first.body.id));
        expect(old?.status).toBe('expired');
      });
    });

    describe('the request', () => {
      it.each([
        { name: 'no items', items: [], field: 'items' },
        {
          name: 'a quantity of 0',
          items: [{ ticketTypeId: crypto.randomUUID(), quantity: 0 }],
          field: 'items.0.quantity',
        },
        {
          name: 'a fractional quantity',
          items: [{ ticketTypeId: crypto.randomUUID(), quantity: 1.5 }],
          field: 'items.0.quantity',
        },
        {
          name: 'a malformed ticket type ID',
          items: [{ ticketTypeId: 'not-a-uuid', quantity: 1 }],
          field: 'items.0.ticketTypeId',
        },
      ])('rejects $name', async ({ items, field }) => {
        const { event } = await createOnSaleEvent();

        const response = await reserve(event.id, { items }, buyerCookie).expect(400);

        expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
        expect(invalidFields(response.body)).toContain(field);
      });

      it('rejects the same ticket type listed twice', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();

        const response = await reserve(
          event.id,
          itemsOf([ticketTypeIds[0]!, 1], [ticketTypeIds[0]!, 1]),
          buyerCookie,
        ).expect(400);

        expect(invalidFields(response.body)).toContain('items');
      });

      it('rejects a request without a session', async () => {
        const { event, ticketTypeIds } = await createOnSaleEvent();

        const response = await reserve(event.id, itemsOf([ticketTypeIds[0]!, 1])).expect(401);

        expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
        expect(await orderCount()).toBe(0);
      });
    });
  });
});
