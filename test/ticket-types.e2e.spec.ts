import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, ticketTypes } from '../src/database/schema/index.js';
import { ErrorCode } from '../src/common/errors/error.codes.js';
import type { ErrorDetail } from '../src/common/errors/error.types.js';
import { SUPPORTED_CURRENCIES } from '../src/common/enums/currencies.js';
import { createTestApp, daysFromNow, signUp } from './helpers.js';

const validEvent = () => ({
  name: 'Palestine Tech Summit',
  description: 'A day of talks and workshops.',
  venue: 'Ramallah Cultural Palace',
  city: 'Ramallah',
  timezone: 'Asia/Hebron',
  currency: SUPPORTED_CURRENCIES[0],
  startDate: daysFromNow(30).toISOString(),
  endDate: daysFromNow(31).toISOString(),
});

const validTicketType = (overrides: Record<string, unknown> = {}) => ({
  title: 'General admission',
  price: 5000,
  capacity: 200,
  perOrderLimit: 6,
  salesStart: daysFromNow(1).toISOString(),
  salesEnd: daysFromNow(29).toISOString(),
  ...overrides,
});

const invalidFields = (body: { error: { details: ErrorDetail[] } }) =>
  body.error.details.map((detail) => detail.field);

describe('Ticket types (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;

  // ── Helpers ────────────────────────────────────────────────────────────────

  const withCookie = (req: request.Test, cookie?: string[]) =>
    cookie ? req.set('Cookie', cookie) : req;

  const postTicketType = (eventId: string, cookie?: string[]) =>
    withCookie(request(app.getHttpServer()).post(`/api/v1/events/${eventId}/ticket-types`), cookie);

  const patchTicketType = (eventId: string, ticketTypeId: string, cookie?: string[]) =>
    withCookie(
      request(app.getHttpServer()).patch(`/api/v1/events/${eventId}/ticket-types/${ticketTypeId}`),
      cookie,
    );

  const getTicketType = (eventId: string, ticketTypeId: string, cookie?: string[]) =>
    withCookie(
      request(app.getHttpServer()).get(`/api/v1/events/${eventId}/ticket-types/${ticketTypeId}`),
      cookie,
    );

  const signUpOrganizer = (overrides = {}) =>
    signUp(app, { name: 'Omar', email: 'omar@mail.com', role: 'organizer', ...overrides });

  const signUpLina = () => signUpOrganizer({ name: 'Lina', email: 'lina@mail.com' });

  const createEvent = async (cookie: string[]) =>
    (
      await request(app.getHttpServer())
        .post('/api/v1/events')
        .set('Cookie', cookie)
        .send(validEvent())
        .expect(201)
    ).body;

  const createTicketType = async (
    eventId: string,
    cookie: string[],
    overrides: Record<string, unknown> = {},
  ) => (await postTicketType(eventId, cookie).send(validTicketType(overrides)).expect(201)).body;

  const setEventStatus = (id: string, status: 'published' | 'cancelled') =>
    db.update(events).set({ status }).where(eq(events.id, id));

  const ticketTypeInDb = async (id: string) =>
    (await db.select().from(ticketTypes).where(eq(ticketTypes.id, id)))[0];

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(getDrizzleToken());
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users CASCADE`);
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── POST ───────────────────────────────────────────────────────────────────

  describe('POST /api/v1/events/:eventId/ticket-types', () => {
    it('lets the organizer add a ticket type, visible by default', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const body = validTicketType();

      const response = await postTicketType(event.id, cookie).send(body).expect(201);

      expect(response.body).toMatchObject({
        id: expect.any(String),
        eventId: event.id,
        title: body.title,
        price: body.price,
        capacity: body.capacity,
        perOrderLimit: body.perOrderLimit,
        salesStart: body.salesStart,
        salesEnd: body.salesEnd,
        status: 'visible',
      });
    });

    it('hides another organizer’s draft event with a 404', async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createEvent(omarCookie);
      const { cookie: linaCookie } = await signUpLina();

      const response = await postTicketType(event.id, linaCookie)
        .send(validTicketType())
        .expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
    });

    it('forbids adding ticket types to someone else’s published event', async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createEvent(omarCookie);
      await setEventStatus(event.id, 'published');
      const { cookie: attendeeCookie } = await signUp(app);

      const response = await postTicketType(event.id, attendeeCookie)
        .send(validTicketType({ title: 'Free VIP', price: 0 }))
        .expect(403);

      expect(response.body.error.code).toBe(ErrorCode.FORBIDDEN);
      expect(await db.select().from(ticketTypes)).toHaveLength(0);
    });

    it('rejects a request without a session', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      const response = await postTicketType(event.id).send(validTicketType()).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
    });

    it('refuses to add ticket types to a cancelled event', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      await setEventStatus(event.id, 'cancelled');

      const response = await postTicketType(event.id, cookie).send(validTicketType()).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
    });

    it('rejects sales that end after the event starts', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie); // starts in 30 days

      const response = await postTicketType(event.id, cookie)
        .send(validTicketType({ salesEnd: daysFromNow(30.5).toISOString() }))
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['salesEnd']);
    });

    it('rejects a per-order limit above the capacity', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      const response = await postTicketType(event.id, cookie)
        .send(validTicketType({ capacity: 100, perOrderLimit: 500 }))
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['perOrderLimit']);
    });
  });

  // ── PATCH ──────────────────────────────────────────────────────────────────

  describe('PATCH /api/v1/events/:eventId/ticket-types/:ticketTypeId', () => {
    it('renames a hidden ticket type without making it visible', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ticketType = await createTicketType(event.id, cookie, { status: 'hidden' });

      const response = await patchTicketType(event.id, ticketType.id, cookie)
        .send({ title: 'Early bird' })
        .expect(200);

      expect(response.body.title).toBe('Early bird');
      expect(response.body.status).toBe('hidden');
    });

    it('rejects a per-order limit above the stored capacity', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ticketType = await createTicketType(event.id, cookie, { capacity: 100 });

      const response = await patchTicketType(event.id, ticketType.id, cookie)
        .send({ perOrderLimit: 101 })
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['perOrderLimit']);
      expect((await ticketTypeInDb(ticketType.id))?.perOrderLimit).toBe(6);
    });

    it('rejects moving the sales end past the event start', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ticketType = await createTicketType(event.id, cookie);

      const response = await patchTicketType(event.id, ticketType.id, cookie)
        .send({ salesEnd: daysFromNow(30.5).toISOString() })
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['salesEnd']);
    });

    it('cannot reach another event’s ticket type through your own event’s URL', async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const omarsEvent = await createEvent(omarCookie);
      const { cookie: linaCookie } = await signUpLina();
      const linasEvent = await createEvent(linaCookie);
      const linasTicketType = await createTicketType(linasEvent.id, linaCookie, { price: 50000 });

      const response = await patchTicketType(omarsEvent.id, linasTicketType.id, omarCookie)
        .send({ price: 1 })
        .expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
      expect((await ticketTypeInDb(linasTicketType.id))?.price).toBe(50000);
    });

    it('gives a stranger the same 403 for a real hidden ticket type and a random id', async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createEvent(omarCookie);
      const hidden = await createTicketType(event.id, omarCookie, { status: 'hidden' });
      await setEventStatus(event.id, 'published');
      const { cookie: linaCookie } = await signUpLina();

      const real = await patchTicketType(event.id, hidden.id, linaCookie)
        .send({ title: 'Mine now' })
        .expect(403);
      const random = await patchTicketType(event.id, randomUUID(), linaCookie)
        .send({ title: 'Mine now' })
        .expect(403);

      expect(real.body).toEqual(random.body);
    });
  });

  // ── GET ────────────────────────────────────────────────────────────────────

  describe('GET /api/v1/events/:eventId/ticket-types/:ticketTypeId', () => {
    it('shows a visible ticket type of a published event to a guest', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ticketType = await createTicketType(event.id, cookie);
      await setEventStatus(event.id, 'published');

      const response = await getTicketType(event.id, ticketType.id).expect(200);

      expect(response.body).toEqual(ticketType);
    });

    it('shows a hidden ticket type to its organizer', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const hidden = await createTicketType(event.id, cookie, { status: 'hidden' });

      const response = await getTicketType(event.id, hidden.id, cookie).expect(200);

      expect(response.body.status).toBe('hidden');
    });

    it('hides a hidden ticket type from a guest with the same 404 as a missing one', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const hidden = await createTicketType(event.id, cookie, { status: 'hidden' });
      await setEventStatus(event.id, 'published');

      const asGuest = await getTicketType(event.id, hidden.id).expect(404);
      const missing = await getTicketType(event.id, randomUUID()).expect(404);

      expect(asGuest.body).toEqual(missing.body);
    });

    it('hides the ticket types of a draft event from a guest', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ticketType = await createTicketType(event.id, cookie);

      const response = await getTicketType(event.id, ticketType.id).expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
    });
  });
});
