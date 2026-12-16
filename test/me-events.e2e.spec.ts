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

const validEvent = (name: string) => ({
  name,
  description: 'A day of talks and workshops.',
  venue: 'Ramallah Cultural Palace',
  city: 'Ramallah',
  timezone: 'Asia/Hebron',
  currency: SUPPORTED_CURRENCIES[0],
  startDate: daysFromNow(30).toISOString(),
  endDate: daysFromNow(31).toISOString(),
});

const MINUTE_MS = 60 * 1000;

const names = (body: { data: { name: string }[] }) => body.data.map((event) => event.name);

describe('My events (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;

  // ── Helpers ────────────────────────────────────────────────────────────────

  const listMyEvents = (
    cookie?: string[],
    query: Record<string, string | number | undefined> = {},
  ) => {
    const req = request(app.getHttpServer()).get('/api/v1/me/events').query(query);
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const signUpOrganizer = (overrides = {}) =>
    signUp(app, { name: 'Omar', email: 'omar@mail.com', role: 'organizer', ...overrides });

  /**
   * Creates "Event 1" … "Event n" through the API, then spaces their creation times
   * a minute apart (Event n is the newest), so the expected order is known exactly.
   * Pass sameCreatedAt to give them all the same timestamp instead.
   */
  const createEvents = async (cookie: string[], count: number, { sameCreatedAt = false } = {}) => {
    const created = [];
    for (let i = 1; i <= count; i++) {
      const response = await request(app.getHttpServer())
        .post('/api/v1/events')
        .set('Cookie', cookie)
        .send(validEvent(`Event ${i}`))
        .expect(201);
      created.push(response.body);
    }

    const base = Date.now() - count * MINUTE_MS;
    for (const [index, event] of created.entries()) {
      const createdAt = new Date(sameCreatedAt ? base : base + index * MINUTE_MS);
      await db.update(events).set({ createdAt }).where(eq(events.id, event.id));
    }

    return created;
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

  // ── Tests ──────────────────────────────────────────────────────────────────

  describe('GET /api/v1/me/events', () => {
    it('returns the first page of 10, newest first, with the total', async () => {
      const { cookie } = await signUpOrganizer();
      await createEvents(cookie, 15);

      const response = await listMyEvents(cookie).expect(200);

      expect(response.body.meta).toEqual({ page: 1, pageSize: 10, total: 15 });
      expect(names(response.body)).toEqual([
        'Event 15',
        'Event 14',
        'Event 13',
        'Event 12',
        'Event 11',
        'Event 10',
        'Event 9',
        'Event 8',
        'Event 7',
        'Event 6',
      ]);
    });

    it('returns the remaining events on page 2', async () => {
      const { cookie } = await signUpOrganizer();
      await createEvents(cookie, 15);

      const response = await listMyEvents(cookie, { page: 2 }).expect(200);

      expect(response.body.meta).toEqual({ page: 2, pageSize: 10, total: 15 });
      expect(names(response.body)).toEqual(['Event 5', 'Event 4', 'Event 3', 'Event 2', 'Event 1']);
    });

    it('returns an empty page past the end, with the real total', async () => {
      const { cookie } = await signUpOrganizer();
      await createEvents(cookie, 15);

      const response = await listMyEvents(cookie, { page: 3 }).expect(200);

      expect(response.body).toEqual({ data: [], meta: { page: 3, pageSize: 10, total: 15 } });
    });

    it('never repeats or skips an event when creation times are identical', async () => {
      const { cookie } = await signUpOrganizer();
      const created = await createEvents(cookie, 15, { sameCreatedAt: true });

      // Walk every page of 4 and collect what comes back.
      const seen: string[] = [];
      for (let page = 1; page <= 4; page++) {
        const response = await listMyEvents(cookie, { page, pageSize: 4 }).expect(200);
        seen.push(...response.body.data.map((event: { id: string }) => event.id));
      }

      // Only the id tie-breaker keeps the order stable between pages.
      expect(seen).toHaveLength(15);
      expect(new Set(seen).size).toBe(15);
      expect(new Set(seen)).toEqual(new Set(created.map((event) => event.id)));
    });

    it("neither lists nor counts another organizer's events", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      await createEvents(omarCookie, 3);
      const { cookie: linaCookie } = await signUpOrganizer({
        name: 'Lina',
        email: 'lina@mail.com',
      });
      await request(app.getHttpServer())
        .post('/api/v1/events')
        .set('Cookie', linaCookie)
        .send(validEvent("Lina's event"))
        .expect(201);

      const response = await listMyEvents(omarCookie).expect(200);

      expect(response.body.meta.total).toBe(3);
      expect(names(response.body)).not.toContain("Lina's event");
    });

    it('includes drafts and other statuses, shown as summaries without the organizer', async () => {
      const { cookie } = await signUpOrganizer();
      const [draft, published, ended] = await createEvents(cookie, 3);
      await db.update(events).set({ status: 'published' }).where(eq(events.id, published.id));
      await db
        .update(events)
        .set({ status: 'published', startDate: daysAgo(3), endDate: daysAgo(2) })
        .where(eq(events.id, ended.id));

      const response = await listMyEvents(cookie).expect(200);

      const statusById = Object.fromEntries(
        response.body.data.map((event: { id: string; status: string }) => [event.id, event.status]),
      );
      expect(statusById).toEqual({
        [draft.id]: 'draft',
        [published.id]: 'published',
        [ended.id]: 'ended', // computed, the same as on the event's own page
      });
      expect(response.body.data[0]).not.toHaveProperty('organizer');
    });

    it('gives an attendee an empty list', async () => {
      const { cookie } = await signUp(app);

      const response = await listMyEvents(cookie).expect(200);

      expect(response.body).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0 } });
    });

    it.each([
      { query: { pageSize: 101 }, field: 'pageSize' },
      { query: { pageSize: 0 }, field: 'pageSize' },
      { query: { page: 0 }, field: 'page' },
      { query: { page: 'abc' }, field: 'page' },
    ])('rejects $query with a validation error on $field', async ({ query, field }) => {
      const { cookie } = await signUpOrganizer();

      const response = await listMyEvents(cookie, query).expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(response.body.error.details.map((detail: { field: string }) => detail.field)).toEqual([
        field,
      ]);
    });

    it('rejects a request without a session', async () => {
      const response = await listMyEvents().expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
    });
  });
});
