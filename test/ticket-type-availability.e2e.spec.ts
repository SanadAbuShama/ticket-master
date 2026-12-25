import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { orderItems, orders } from '../src/database/index.js';
import { TicketTypesRepository } from '../src/events/index.js';
import { addTicketType, createEvent, createTestApp, signUp } from './helpers.js';
import { minutesFromNow } from './dates.js';

type OrderStatus = (typeof orders.$inferInsert)['status'];

describe('Ticket type availability (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;
  let repository: TicketTypesRepository;
  let buyerCount = 0;

  // ── Helpers ────────────────────────────────────────────────────────────────

  const setUpEvent = async (): Promise<{ eventId: string; generalId: string; vipId: string }> => {
    const { cookie } = await signUp(app, {
      name: 'Omar',
      email: 'omar@mail.com',
      role: 'organizer',
    });

    const event = await createEvent(app, cookie);
    const general = await addTicketType(app, event.id, cookie, { title: 'General', capacity: 10 });
    const vip = await addTicketType(app, event.id, cookie, {
      title: 'VIP',
      capacity: 5,
      perOrderLimit: 2,
    });
    return { eventId: event.id, generalId: general.id, vipId: vip.id };
  };

  const insertOrder = async (
    eventId: string,
    ticketTypeId: string,
    quantity: number,
    status: OrderStatus,
    expiresAt = minutesFromNow(10),
  ) => {
    buyerCount += 1;
    const [order] = await db
      .insert(orders)
      .values({
        eventId,
        buyerEmail: `buyer${buyerCount}@mail.com`,
        buyerName: `Buyer ${buyerCount}`,
        status,
        totalAmount: 0,
        currency: 'ILS',
        expiresAt,
        paidAt: status === 'paid' ? new Date() : null,
        cancelledAt: status === 'cancelled' ? new Date() : null,
      })
      .returning({ id: orders.id });
    if (!order) {
      throw new Error('Expected the order to be inserted');
    }

    await db.insert(orderItems).values({ orderId: order.id, ticketTypeId, quantity, unitPrice: 0 });
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(getDrizzleToken());
    repository = app.get(TicketTypesRepository);
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users CASCADE`);
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── Tests ──────────────────────────────────────────────────────────────────

  describe('countAvailability', () => {
    it('counts paid orders as sold and active holds as held, ignoring expired holds', async () => {
      const { eventId, generalId } = await setUpEvent();
      await insertOrder(eventId, generalId, 3, 'paid');
      await insertOrder(eventId, generalId, 2, 'pending_payment', minutesFromNow(5));
      // Still pending in the database, but its time is up: it holds nothing.
      await insertOrder(eventId, generalId, 4, 'pending_payment', minutesFromNow(-5));

      const availability = await repository.countAvailability([generalId]);

      expect(availability.get(generalId)).toEqual({
        ticketTypeId: generalId,
        capacity: 10,
        sold: 3,
        held: 2,
        available: 5,
      });
    });

    it("reports a ticket type with no orders as fully available, unaffected by another's orders", async () => {
      const { eventId, generalId, vipId } = await setUpEvent();
      await insertOrder(eventId, generalId, 3, 'paid');

      const availability = await repository.countAvailability([generalId, vipId]);

      expect(availability.size).toBe(2);
      expect(availability.get(generalId)?.sold).toBe(3);
      expect(availability.get(vipId)).toEqual({
        ticketTypeId: vipId,
        capacity: 5,
        sold: 0,
        held: 0,
        available: 5,
      });
    });

    it('frees the seats of cancelled, refunded and expired orders', async () => {
      const { eventId, generalId } = await setUpEvent();
      await insertOrder(eventId, generalId, 3, 'cancelled');
      await insertOrder(eventId, generalId, 2, 'refunded');
      await insertOrder(eventId, generalId, 1, 'expired');

      const availability = await repository.countAvailability([generalId]);

      expect(availability.get(generalId)).toMatchObject({ sold: 0, held: 0, available: 10 });
    });

    it('leaves out IDs that do not exist', async () => {
      const { generalId } = await setUpEvent();

      const availability = await repository.countAvailability([generalId, randomUUID()]);

      expect([...availability.keys()]).toEqual([generalId]);
    });

    it('returns an empty map for an empty list', async () => {
      const availability = await repository.countAvailability([]);

      expect(availability.size).toBe(0);
    });
  });
});
