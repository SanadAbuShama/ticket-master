import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, orders, tickets, ticketTypes } from '../src/database/index.js';
import { TicketTypesRepository } from '../src/events/index.js';
import { OrdersService } from '../src/orders/index.js';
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
const TICKET_CODE = /^[A-Za-z0-9_-]{22}$/;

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

  const signUpLina = async () =>
    (await signUp(app, { name: 'Lina', email: 'lina@mail.com' })).cookie;

  const reserve = (eventId: string, body: object, cookie?: string[]) =>
    withCookie(request(app.getHttpServer()).post(`/api/v1/events/${eventId}/orders`), cookie).send(
      body,
    );

  const confirm = (orderId: string, cookie?: string[]) =>
    withCookie(request(app.getHttpServer()).post(`/api/v1/orders/${orderId}/confirm`), cookie);

  /** Sara holds 2 General and 1 VIP, both free. */
  const createPendingOrder = async (vipOverrides: Record<string, unknown> = {}) => {
    const { event, ticketTypeIds } = await createOnSaleEvent(
      { title: 'General' },
      { title: 'VIP', capacity: 5, ...vipOverrides },
    );
    const [generalId, vipId] = ticketTypeIds;
    const response = await reserve(
      event.id,
      itemsOf([generalId!, 2], [vipId!, 1]),
      buyerCookie,
    ).expect(201);

    return {
      eventId: event.id,
      generalId: generalId!,
      vipId: vipId!,
      orderId: response.body.id,
    };
  };

  /** Signs up another buyer and reserves one ticket for them; returns the order's ID. */
  const reserveAs = async (name: string, eventId: string, ticketTypeId: string) => {
    const { cookie } = await signUp(app, { name, email: `${name.toLowerCase()}@mail.com` });
    const response = await reserve(eventId, itemsOf([ticketTypeId, 1]), cookie).expect(201);
    return response.body.id;
  };

  /** Moves an order's hold into the past, instead of waiting 10 minutes. */
  const makeOverdue = (orderId: string) =>
    db
      .update(orders)
      .set({ expiresAt: minutesFromNow(-1) })
      .where(eq(orders.id, orderId));

  const expireOverdueOrders = () => app.get(OrdersService).expireOverdueOrders();

  const availabilityOf = async (ticketTypeId: string) =>
    (await app.get(TicketTypesRepository).countAvailability([ticketTypeId])).get(ticketTypeId);

  const statusOf = async (orderId: string) =>
    (await db.select({ status: orders.status }).from(orders).where(eq(orders.id, orderId)))[0]
      ?.status;

  const orderCount = () => db.$count(orders);

  const ticketCount = () => db.$count(tickets);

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

  describe('POST /api/v1/orders/:id/confirm', () => {
    describe('completing an order', () => {
      it('marks a pending free order paid and issues one ticket per admission', async () => {
        const { orderId, generalId, vipId } = await createPendingOrder();

        const response = await confirm(orderId, buyerCookie).expect(200);

        expect(response.body).toMatchObject({ id: orderId, status: 'paid', total: 0 });
        expect(response.body.tickets).toHaveLength(3);
        for (const ticket of response.body.tickets) {
          expect(ticket).toEqual({
            id: expect.any(String),
            code: expect.stringMatching(TICKET_CODE),
            ticketTypeId: expect.any(String),
            title: expect.any(String),
            status: 'valid',
          });
        }

        const ticketTypeIdsOf = response.body.tickets.map(
          (ticket: { ticketTypeId: string }) => ticket.ticketTypeId,
        );
        expect(ticketTypeIdsOf.filter((id: string) => id === generalId)).toHaveLength(2);
        expect(ticketTypeIdsOf.filter((id: string) => id === vipId)).toHaveLength(1);

        const codes = response.body.tickets.map((ticket: { code: string }) => ticket.code);
        expect(new Set(codes).size).toBe(3);
      });

      it('moves the seats from held to sold, leaving availability unchanged', async () => {
        const { orderId, generalId } = await createPendingOrder();
        expect(await availabilityOf(generalId)).toMatchObject({ sold: 0, held: 2, available: 8 });

        await confirm(orderId, buyerCookie).expect(200);

        expect(await availabilityOf(generalId)).toMatchObject({ sold: 2, held: 0, available: 8 });
      });

      it('returns the same order and tickets when confirmed again', async () => {
        const { orderId } = await createPendingOrder();
        const first = await confirm(orderId, buyerCookie).expect(200);

        const second = await confirm(orderId, buyerCookie).expect(200);

        expect(second.body).toEqual(first.body);
        expect(await ticketCount()).toBe(3);
      });

      it('creates the tickets once when two confirms arrive at the same moment', async () => {
        const { orderId } = await createPendingOrder();

        const [first, second] = await Promise.all([
          confirm(orderId, buyerCookie),
          confirm(orderId, buyerCookie),
        ]);

        // The second waits for the first's lock, then finds the order already paid.
        expect([first.status, second.status]).toEqual([200, 200]);
        expect(second.body.tickets).toEqual(first.body.tickets);
        expect(await ticketCount()).toBe(3);
      });
    });

    describe('orders that cannot be completed', () => {
      it('refuses a hold whose time is up, issuing no tickets', async () => {
        const { orderId } = await createPendingOrder();
        await makeOverdue(orderId);

        const response = await confirm(orderId, buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.ORDER_EXPIRED);
        expect(await ticketCount()).toBe(0);
      });

      it('refuses an order that is no longer pending', async () => {
        const { orderId } = await createPendingOrder();
        await db.update(orders).set({ status: 'cancelled' }).where(eq(orders.id, orderId));

        const response = await confirm(orderId, buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.ORDER_NOT_PENDING);
      });

      it('refuses an order that costs money with PAYMENT_REQUIRED', async () => {
        const { orderId } = await createPendingOrder({ price: 5000 });

        const response = await confirm(orderId, buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.PAYMENT_REQUIRED);
        expect(await statusOf(orderId)).toBe('pending_payment');
        expect(await ticketCount()).toBe(0);
      });

      it('refuses a hold on an event that was cancelled after it was made', async () => {
        const { orderId, eventId } = await createPendingOrder();
        await db.update(events).set({ status: 'cancelled' }).where(eq(events.id, eventId));

        const response = await confirm(orderId, buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_PUBLISHED);
      });

      it('refuses a hold on an event that has started since it was made', async () => {
        const { orderId, eventId } = await createPendingOrder();
        await db
          .update(events)
          .set({ startDate: daysAgo(1), endDate: daysFromNow(1) })
          .where(eq(events.id, eventId));

        const response = await confirm(orderId, buyerCookie).expect(409);

        expect(response.body.error.code).toBe(ErrorCode.EVENT_ALREADY_STARTED);
      });
    });

    describe('access (BR-12)', () => {
      it("gives another user the same 404 for someone else's order as for a random ID", async () => {
        const { orderId } = await createPendingOrder();
        const linaCookie = await signUpLina();

        const theirs = await confirm(orderId, linaCookie).expect(404);
        const missing = await confirm(crypto.randomUUID(), linaCookie).expect(404);

        expect(theirs.body.error).toEqual(missing.body.error);
        expect(await statusOf(orderId)).toBe('pending_payment');
      });

      it('rejects a malformed order ID', async () => {
        const response = await confirm('not-a-uuid', buyerCookie).expect(400);

        expect(invalidFields(response.body)).toContain('id');
      });

      it('rejects a request without a session', async () => {
        const { orderId } = await createPendingOrder();

        const response = await confirm(orderId).expect(401);

        expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
        expect(await statusOf(orderId)).toBe('pending_payment');
      });
    });
  });

  describe('expireOverdueOrders (the cleanup job)', () => {
    it('marks only overdue holds as expired, and says how many it changed', async () => {
      const { event, ticketTypeIds } = await createOnSaleEvent();
      const [ticketTypeId] = ticketTypeIds;

      const overdue = await reserveAs('Lina', event.id, ticketTypeId!);
      await makeOverdue(overdue);

      const active = await reserveAs('Noor', event.id, ticketTypeId!);

      // A paid order's hold time has passed too, but it must stay paid.
      const paid = await reserveAs('Yara', event.id, ticketTypeId!);
      await db
        .update(orders)
        .set({ status: 'paid', paidAt: new Date(), expiresAt: minutesFromNow(-1) })
        .where(eq(orders.id, paid));

      expect(await expireOverdueOrders()).toBe(1);

      expect(await statusOf(overdue)).toBe('expired');
      expect(await statusOf(active)).toBe('pending_payment');
      expect(await statusOf(paid)).toBe('paid');
    });

    it('changes nothing when run again', async () => {
      const { event, ticketTypeIds } = await createOnSaleEvent();
      const overdue = await reserveAs('Lina', event.id, ticketTypeIds[0]!);
      await makeOverdue(overdue);
      await expireOverdueOrders();

      expect(await expireOverdueOrders()).toBe(0);
      expect(await statusOf(overdue)).toBe('expired');
    });

    it('is only bookkeeping: an overdue hold frees its seats before the job runs', async () => {
      const { event, ticketTypeIds } = await createOnSaleEvent();
      const [ticketTypeId] = ticketTypeIds;
      const overdue = await reserveAs('Lina', event.id, ticketTypeId!);
      await makeOverdue(overdue);

      // The job hasn't run: the stored status still says pending...
      expect(await statusOf(overdue)).toBe('pending_payment');
      // ...but the seats are already back on sale.
      expect(await availabilityOf(ticketTypeId!)).toMatchObject({ held: 0, available: 10 });
    });
  });
});
