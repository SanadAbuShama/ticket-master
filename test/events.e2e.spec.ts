import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/database/schema/index.js';
import { ErrorCode, messageByCode } from '../src/common/errors/error.codes.js';
import type { ErrorDetail } from '../src/common/errors/error.types.js';
import { createTestApp, daysAgo, daysFromNow, signUp } from './helpers.js';
import type { createEventRequestSchema } from '../src/events/event.request.js';
import { z } from 'zod';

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
        startDate,
        endDate,
        status: 'draft',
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
});
