import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events, users } from '../src/database/schema/index.js';
import { ErrorCode, messageByCode } from '../src/common/errors/error.codes.js';
import type { ErrorDetail } from '../src/common/errors/error.types.js';
import { createTestApp, daysAgo, daysFromNow, signUp } from './helpers.js';
import type { createEventRequestSchema } from '../src/events/event.request.js';
import type { z } from 'zod';

type CreateEventBody = z.input<typeof createEventRequestSchema>;

const validEvent = (overrides: Record<string, unknown> = {}) => ({
  ...({
    name: 'Palestine Tech Summit',
    description: 'A day of talks and workshops.',
    venue: 'Ramallah Cultural Palace',
    city: 'Ramallah',
    timezone: 'Asia/Hebron',
    startDate: daysFromNow(30).toISOString(),
    endDate: daysFromNow(31).toISOString(),
    currency: 'ILS',
  } satisfies CreateEventBody),
  ...overrides,
});

const invalidFields = (body: { error: { details: ErrorDetail[] } }) =>
  body.error.details.map((detail) => detail.field);

describe('Events (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;

  const createEvent = (cookie?: string[]) => {
    const req = request(app.getHttpServer()).post('/api/v1/events');
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const signUpOrganizer = (overrides = {}) =>
    signUp(app, { name: 'Omar', email: 'omar@mail.com', role: 'organizer', ...overrides });

  const signUpAdmin = async () => {
    const signedUp = await signUp(app, { name: 'Ada', email: 'ada@mail.com' });
    await db
      .update(users)
      .set({ roles: ['admin'] })
      .where(eq(users.id, signedUp.user.id));
    return signedUp;
  };

  const createDraft = async (cookie: string[]) =>
    (await createEvent(cookie).send(validEvent()).expect(201)).body;

  const setStatus = (id: string, status: 'published' | 'cancelled') =>
    db.update(events).set({ status }).where(eq(events.id, id));

  const getEvent = (id: string, cookie?: string[]) => {
    const req = request(app.getHttpServer()).get(`/api/v1/events/${id}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const editEvent = (id: string, cookie?: string[]) => {
    const req = request(app.getHttpServer()).patch(`/api/v1/events/${id}`);
    return cookie ? req.set('Cookie', cookie) : req;
  };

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

  describe('POST /api/v1/events', () => {
    it('forbids an attendee from creating an event, and saves nothing', async () => {
      const { cookie } = await signUp(app);

      const response = await createEvent(cookie).send(validEvent()).expect(403);

      expect(response.body).toEqual({
        error: {
          code: ErrorCode.FORBIDDEN,
          message: messageByCode[ErrorCode.FORBIDDEN],
        },
      });
      expect(await db.select().from(events)).toHaveLength(0);
    });

    it('rejects a request without a session', async () => {
      const response = await createEvent().send(validEvent()).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
      expect(await db.select().from(events)).toHaveLength(0);
    });

    it('lets an organizer create a draft event owned by them', async () => {
      const { cookie, user } = await signUpOrganizer();
      const startDate = daysFromNow(30).toISOString();
      const endDate = daysFromNow(31).toISOString();

      const response = await createEvent(cookie)
        .send(validEvent({ startDate, endDate }))
        .expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        name: 'Palestine Tech Summit',
        description: 'A day of talks and workshops.',
        venue: 'Ramallah Cultural Palace',
        city: 'Ramallah',
        timezone: 'Asia/Hebron',
        currency: 'ILS',
        startDate,
        endDate,
        status: 'draft',
        images: [],
        organizer: { id: user.id, name: 'Omar' },
        createdAt: expect.any(String),
      });

      const rows = await db.select().from(events);
      expect(rows).toHaveLength(1);
      expect(rows[0]?.createdBy).toBe(user.id);
    });

    it('rejects missing and blank fields and lists them', async () => {
      const { cookie } = await signUpOrganizer();

      const response = await createEvent(cookie)
        .send(validEvent({ name: '   ', venue: undefined }))
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(expect.arrayContaining(['name', 'venue']));
      expect(await db.select().from(events)).toHaveLength(0);
    });

    it('rejects an end date before the start date, reporting it on endDate', async () => {
      const { cookie } = await signUpOrganizer();

      const response = await createEvent(cookie)
        .send(
          validEvent({
            startDate: daysFromNow(30).toISOString(),
            endDate: daysFromNow(29).toISOString(),
          }),
        )
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['endDate']);
    });

    it('rejects a start date in the past', async () => {
      const { cookie } = await signUpOrganizer();

      const response = await createEvent(cookie)
        .send(
          validEvent({
            startDate: daysAgo(1).toISOString(),
            endDate: daysFromNow(1).toISOString(),
          }),
        )
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toContain('startDate');
    });

    it('rejects a time zone that does not exist', async () => {
      const { cookie } = await signUpOrganizer();

      const response = await createEvent(cookie)
        .send(validEvent({ timezone: 'Mars/Olympus_Mons' }))
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['timezone']);
    });

    it('ignores status and createdBy sent in the body', async () => {
      const { user: someoneElse } = await signUpOrganizer({ name: 'Lina', email: 'lina@mail.com' });
      const { cookie, user } = await signUpOrganizer();

      const response = await createEvent(cookie)
        .send(validEvent({ status: 'published', createdBy: someoneElse.id }))
        .expect(201);

      expect(response.body.status).toBe('draft');
      expect(response.body.organizer.id).toBe(user.id);

      const [row] = await db.select().from(events);
      expect(row?.status).toBe('draft');
      expect(row?.createdBy).toBe(user.id);
    });
  });

  describe('GET /api/v1/events/:id', () => {
    it('shows a published event to a guest', async () => {
      const { cookie, user } = await signUpOrganizer();
      const created = await createDraft(cookie);
      await setStatus(created.id, 'published');

      const response = await getEvent(created.id).expect(200);

      expect(response.body).toEqual({
        ...created,
        status: 'published',
        organizer: { id: user.id, name: 'Omar' },
      });
    });

    it('shows a cancelled event to a guest', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createDraft(cookie);
      await setStatus(created.id, 'cancelled');

      const response = await getEvent(created.id).expect(200);

      expect(response.body.status).toBe('cancelled');
    });

    it('shows a draft to its organizer', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createDraft(cookie);

      const response = await getEvent(created.id, cookie).expect(200);

      expect(response.body).toEqual(created);
    });

    it('shows a draft to an admin', async () => {
      const { cookie: organizerCookie } = await signUpOrganizer();
      const created = await createDraft(organizerCookie);
      const { cookie: adminCookie } = await signUpAdmin();

      const response = await getEvent(created.id, adminCookie).expect(200);

      expect(response.body).toEqual(created);
    });

    it('hides a draft from everyone else with the exact same 404 as a missing event', async () => {
      const { cookie: organizerCookie } = await signUpOrganizer();
      const draft = await createDraft(organizerCookie);
      const { cookie: otherOrganizerCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });
      const { cookie: attendeeCookie } = await signUp(app);

      const missing = await getEvent(randomUUID()).expect(404);
      expect(missing.body).toEqual({
        error: {
          code: ErrorCode.NOT_FOUND,
          message: messageByCode[ErrorCode.NOT_FOUND],
        },
      });

      const asOtherOrganizer = await getEvent(draft.id, otherOrganizerCookie).expect(404);
      const asAttendee = await getEvent(draft.id, attendeeCookie).expect(404);
      const asGuest = await getEvent(draft.id).expect(404);

      expect(asOtherOrganizer.body).toEqual(missing.body);
      expect(asAttendee.body).toEqual(missing.body);
      expect(asGuest.body).toEqual(missing.body);
    });

    it('rejects a malformed id with a validation error', async () => {
      const response = await getEvent('not-a-uuid').expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['id']);
    });

    it('treats an unknown session cookie as a guest', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createDraft(cookie);
      await setStatus(created.id, 'published');

      const response = await getEvent(created.id, ['__Host-sid=not-a-real-session']).expect(200);

      expect(response.body.id).toBe(created.id);
    });

    it('shows a published event whose end date has passed as ended', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createDraft(cookie);

      await db
        .update(events)
        .set({ status: 'published', startDate: daysAgo(3), endDate: daysAgo(2) })
        .where(eq(events.id, created.id));

      const response = await getEvent(created.id).expect(200);

      expect(response.body.status).toBe('ended');

      const [row] = await db.select().from(events).where(eq(events.id, created.id));
      expect(row?.status).toBe('published');
    });

    it('keeps a past cancelled event as cancelled', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createDraft(cookie);

      await db
        .update(events)
        .set({ status: 'cancelled', startDate: daysAgo(3), endDate: daysAgo(2) })
        .where(eq(events.id, created.id));

      const response = await getEvent(created.id).expect(200);

      expect(response.body.status).toBe('cancelled');
    });
  });

  describe('PATCH /api/v1/events/:id', () => {
    it('lets the owner rename their draft, and leaves other events alone', async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const { cookie: linaCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });
      const omarEvent = await createDraft(omarCookie);
      const linaEvent = await createDraft(linaCookie);

      const response = await editEvent(omarEvent.id, omarCookie)
        .send({ name: 'Renamed Summit' })
        .expect(200);

      expect(response.body).toEqual({ ...omarEvent, name: 'Renamed Summit' });

      const [linaEventInDb] = await db.select().from(events).where(eq(events.id, linaEvent.id));
      expect(linaEventInDb?.name).toBe('Palestine Tech Summit');
    });

    it('lets an admin edit an event they do not own', async () => {
      const { cookie: organizerCookie } = await signUpOrganizer();
      const event = await createDraft(organizerCookie);
      const { cookie: adminCookie } = await signUpAdmin();

      const response = await editEvent(event.id, adminCookie)
        .send({ name: 'Fixed by an admin' })
        .expect(200);

      expect(response.body.name).toBe('Fixed by an admin');
      expect(response.body.organizer).toEqual(event.organizer);
    });

    it('rejects an end date before the stored start date', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);

      const response = await editEvent(event.id, cookie)
        .send({ endDate: daysFromNow(29).toISOString() })
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['endDate']);

      const [row] = await db.select().from(events).where(eq(events.id, event.id));
      expect(row?.endDate.toISOString()).toBe(event.endDate);
    });

    it('rejects an empty body', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);

      const response = await editEvent(event.id, cookie).send({}).expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
    });

    it("hides another organizer's draft with a 404", async () => {
      const { cookie: ownerCookie } = await signUpOrganizer();
      const draft = await createDraft(ownerCookie);
      const { cookie: strangerCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });

      const response = await editEvent(draft.id, strangerCookie)
        .send({ name: 'Hijacked' })
        .expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
    });

    it('hides a draft even when the body is invalid (permission is checked first)', async () => {
      const { cookie: ownerCookie } = await signUpOrganizer();
      const draft = await createDraft(ownerCookie);
      const { cookie: strangerCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });

      // End before the stored start: invalid, but a stranger must not learn that.
      const response = await editEvent(draft.id, strangerCookie)
        .send({ endDate: daysFromNow(1).toISOString() })
        .expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
    });

    it("forbids editing another organizer's published event", async () => {
      const { cookie: ownerCookie } = await signUpOrganizer();
      const event = await createDraft(ownerCookie);
      await setStatus(event.id, 'published');
      const { cookie: strangerCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });

      const response = await editEvent(event.id, strangerCookie)
        .send({ name: 'Hijacked' })
        .expect(403);

      expect(response.body.error.code).toBe(ErrorCode.FORBIDDEN);

      const [row] = await db.select().from(events).where(eq(events.id, event.id));
      expect(row?.name).toBe('Palestine Tech Summit');
    });

    it('refuses to edit a cancelled event', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);
      await setStatus(event.id, 'cancelled');

      const response = await editEvent(event.id, cookie).send({ name: 'Too late' }).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
    });

    it('refuses to edit an event that has ended', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);
      await db
        .update(events)
        .set({ status: 'published', startDate: daysAgo(3), endDate: daysAgo(2) })
        .where(eq(events.id, event.id));

      const response = await editEvent(event.id, cookie).send({ name: 'Too late' }).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
    });

    it('rejects a request without a session', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);

      const response = await editEvent(event.id).send({ name: 'Anonymous' }).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
    });

    it('rejects moving the start before a ticket type stops selling', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createDraft(cookie);

      await request(app.getHttpServer())
        .post(`/api/v1/events/${event.id}/ticket-types`)
        .set('Cookie', cookie)
        .send({
          title: 'General admission',
          price: 5000,
          capacity: 200,
          perOrderLimit: 6,
          salesStart: daysFromNow(1).toISOString(),
          salesEnd: daysFromNow(29).toISOString(),
        })
        .expect(201);

      const response = await editEvent(event.id, cookie)
        .send({ startDate: daysFromNow(20).toISOString() })
        .expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(invalidFields(response.body)).toEqual(['startDate']);

      const [row] = await db.select().from(events).where(eq(events.id, event.id));
      expect(row?.startDate.toISOString()).toBe(event.startDate);
    });
  });
});
