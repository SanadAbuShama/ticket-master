import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/database/schema/index.js';
import { ErrorCode } from '../src/common/errors/error.codes.js';
import { SUPPORTED_CURRENCIES } from '../src/common/enums/currencies.js';
import { createTestApp, daysAgo, daysFromNow, signUp } from './helpers.js';

// The event starts in 30 days; its ticket types sell from tomorrow until the day before.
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

describe('Event lifecycle (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;

  // ── Helpers ────────────────────────────────────────────────────────────────

  const publish = (eventId: string, cookie?: string[]) => {
    const req = request(app.getHttpServer()).post(`/api/v1/events/${eventId}/publish`);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const getEvent = (eventId: string) =>
    request(app.getHttpServer()).get(`/api/v1/events/${eventId}`);

  const signUpOrganizer = (overrides = {}) =>
    signUp(app, { name: 'Omar', email: 'omar@mail.com', role: 'organizer', ...overrides });

  const createEvent = async (cookie: string[]) =>
    (
      await request(app.getHttpServer())
        .post('/api/v1/events')
        .set('Cookie', cookie)
        .send(validEvent())
        .expect(201)
    ).body;

  const addTicketType = async (
    eventId: string,
    cookie: string[],
    overrides: Record<string, unknown> = {},
  ) =>
    (
      await request(app.getHttpServer())
        .post(`/api/v1/events/${eventId}/ticket-types`)
        .set('Cookie', cookie)
        .send(validTicketType(overrides))
        .expect(201)
    ).body;

  const createPublishableDraft = async (cookie: string[]) => {
    const event = await createEvent(cookie);
    await addTicketType(event.id, cookie);
    return event;
  };

  const statusInDb = async (eventId: string) =>
    (await db.select().from(events).where(eq(events.id, eventId)))[0]?.status;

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

  const cancel = (eventId: string, cookie?: string[]) => {
    const req = request(app.getHttpServer()).post(`/api/v1/events/${eventId}/cancel`);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  /** A published event, created and published through the API. */
  const createPublishedEvent = async (cookie: string[]) => {
    const event = await createPublishableDraft(cookie);
    await publish(event.id, cookie).expect(200);
    return event;
  };

  // ── Tests ──────────────────────────────────────────────────────────────────

  describe('POST /api/v1/events/:id/publish', () => {
    it('publishes a draft with a visible ticket type, making it public', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);

      // A draft is hidden from guests...
      await getEvent(event.id).expect(404);

      const response = await publish(event.id, cookie).expect(200);
      expect(response.body).toEqual({ ...event, status: 'published' });

      // ...and visible once published.
      const asGuest = await getEvent(event.id).expect(200);
      expect(asGuest.body.status).toBe('published');
    });

    it('refuses a draft with no ticket types', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      const response = await publish(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_HAS_NO_TICKET_TYPES);
      expect(await statusInDb(event.id)).toBe('draft');
    });

    it('refuses a draft whose only ticket type is hidden', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      await addTicketType(event.id, cookie, { status: 'hidden' });

      const response = await publish(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_HAS_NO_TICKET_TYPES);
    });

    it('refuses to publish an event twice', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);
      await publish(event.id, cookie).expect(200);

      const response = await publish(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_ALREADY_PUBLISHED);
    });

    it('lets only one of two simultaneous publishes succeed', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);

      const [first, second] = await Promise.all([
        publish(event.id, cookie),
        publish(event.id, cookie),
      ]);

      expect([first.status, second.status]).toEqual(expect.arrayContaining([200, 409]));
      expect(await statusInDb(event.id)).toBe('published');
    });

    it('refuses a cancelled event', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);
      await db.update(events).set({ status: 'cancelled' }).where(eq(events.id, event.id));

      const response = await publish(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
      expect(await statusInDb(event.id)).toBe('cancelled');
    });

    it('refuses a draft whose start date has already passed', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);
      // Started yesterday, ends tomorrow: still a draft, but too late to go on sale.
      await db
        .update(events)
        .set({ startDate: daysAgo(1), endDate: daysFromNow(1) })
        .where(eq(events.id, event.id));

      const response = await publish(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_ALREADY_STARTED);
      expect(await statusInDb(event.id)).toBe('draft');
    });

    it("hides another organizer's draft with a 404", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createPublishableDraft(omarCookie);
      const { cookie: linaCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });

      const response = await publish(event.id, linaCookie).expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
      expect(await statusInDb(event.id)).toBe('draft');
    });

    it('rejects a request without a session', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);

      const response = await publish(event.id).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
    });
  });

  describe('POST /api/v1/events/:id/cancel', () => {
    it('cancels a published event, which stays visible as cancelled', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);

      const response = await cancel(event.id, cookie).expect(200);
      expect(response.body).toEqual({ ...event, status: 'cancelled' });

      // Ticket holders and visitors still need to see that it was cancelled.
      const asGuest = await getEvent(event.id).expect(200);
      expect(asGuest.body.status).toBe('cancelled');
    });

    it('makes a cancelled event impossible to edit or publish again', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);
      await cancel(event.id, cookie).expect(200);

      const edit = await request(app.getHttpServer())
        .patch(`/api/v1/events/${event.id}`)
        .set('Cookie', cookie)
        .send({ name: 'Back on' })
        .expect(409);
      const republish = await publish(event.id, cookie).expect(409);

      expect(edit.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
      expect(republish.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
      expect(await statusInDb(event.id)).toBe('cancelled');
    });

    it('refuses to cancel an event twice', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);
      await cancel(event.id, cookie).expect(200);

      const response = await cancel(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
    });

    it('refuses to cancel a draft', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishableDraft(cookie);

      const response = await cancel(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_PUBLISHED);
      expect(await statusInDb(event.id)).toBe('draft');
    });

    it('refuses to cancel an event that has ended', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);
      // The API won't accept past dates, so move the event into the past directly.
      await db
        .update(events)
        .set({ startDate: daysAgo(3), endDate: daysAgo(2) })
        .where(eq(events.id, event.id));

      const response = await cancel(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
      expect(await statusInDb(event.id)).toBe('published');
    });

    it("forbids cancelling another organizer's published event", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createPublishedEvent(omarCookie);
      const { cookie: linaCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });

      const response = await cancel(event.id, linaCookie).expect(403);

      expect(response.body.error.code).toBe(ErrorCode.FORBIDDEN);
      expect(await statusInDb(event.id)).toBe('published');
    });

    it('lets only one of two simultaneous cancels succeed', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);

      const [first, second] = await Promise.all([
        cancel(event.id, cookie),
        cancel(event.id, cookie),
      ]);

      expect([first.status, second.status]).toEqual(expect.arrayContaining([200, 409]));
      expect(await statusInDb(event.id)).toBe('cancelled');
    });

    it('rejects a request without a session', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createPublishedEvent(cookie);

      const response = await cancel(event.id).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
      expect(await statusInDb(event.id)).toBe('published');
    });
  });
});
