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

const [CURRENCY, OTHER_CURRENCY] = SUPPORTED_CURRENCIES;
const DAY = 1;

type EventSpec = {
  name?: string;
  city?: string;
  currency?: string;
  startsInDays?: number;
  prices?: number[];
  hiddenPrices?: number[];
};

const names = (body: { data: { name: string }[] }) => body.data.map((event) => event.name);

describe('Discover events (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;
  let cookie: string[];

  // ── Helpers ────────────────────────────────────────────────────────────────

  const discover = (query: Record<string, string | number | undefined> = {}) =>
    request(app.getHttpServer()).get('/api/v1/events').query(query);

  const api = () => request(app.getHttpServer());

  const createDraft = async ({
    name = 'Palestine Tech Summit',
    city = 'Ramallah',
    currency = CURRENCY,
    startsInDays = 30,
    prices = [5000],
    hiddenPrices = [],
  }: EventSpec = {}) => {
    const event = (
      await api()
        .post('/api/v1/events')
        .set('Cookie', cookie)
        .send({
          name,
          description: 'An event.',
          venue: 'Cultural Palace',
          city,
          timezone: 'Asia/Hebron',
          currency,
          startDate: daysFromNow(startsInDays).toISOString(),
          endDate: daysFromNow(startsInDays + DAY).toISOString(),
        })
        .expect(201)
    ).body;

    const ticketTypes = [
      ...prices.map((price) => ({ price, status: 'visible' })),
      ...hiddenPrices.map((price) => ({ price, status: 'hidden' })),
    ];
    for (const [index, { price, status }] of ticketTypes.entries()) {
      await api()
        .post(`/api/v1/events/${event.id}/ticket-types`)
        .set('Cookie', cookie)
        .send({
          title: `Tier ${index + 1}`,
          price,
          status,
          capacity: 100,
          perOrderLimit: 4,
          salesStart: daysFromNow(0.1).toISOString(),
          salesEnd: daysFromNow(startsInDays - 0.5).toISOString(), // closes before the event starts
        })
        .expect(201);
    }

    return event;
  };

  const publishEvent = (id: string) =>
    api().post(`/api/v1/events/${id}/publish`).set('Cookie', cookie).expect(200);

  const createPublished = async (spec: EventSpec = {}) => {
    const event = await createDraft(spec);
    await publishEvent(event.id);
    return event;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(getDrizzleToken());
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users CASCADE`);
    ({ cookie } = await signUp(app, {
      name: 'Omar',
      email: 'omar@mail.com',
      role: 'organizer',
    }));
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── Base rules ─────────────────────────────────────────────────────────────

  describe('what appears', () => {
    it('lists only published events that have not started yet', async () => {
      await createPublished({ name: 'Upcoming' });
      await createDraft({ name: 'Draft' });

      const cancelled = await createPublished({ name: 'Cancelled' });
      await api().post(`/api/v1/events/${cancelled.id}/cancel`).set('Cookie', cookie).expect(200);

      const started = await createPublished({ name: 'Started' });
      await db
        .update(events)
        .set({ startDate: daysAgo(1), endDate: daysFromNow(1) })
        .where(eq(events.id, started.id));

      const response = await discover().expect(200);

      expect(names(response.body)).toEqual(['Upcoming']);
      expect(response.body.meta.total).toBe(1);
    });

    it('is open to guests and returns summaries without the organizer', async () => {
      await createPublished();

      const response = await discover().expect(200); // no cookie

      expect(response.body.data[0]).toMatchObject({ status: 'published' });
      expect(response.body.data[0]).not.toHaveProperty('organizer');
    });
  });

  // ── Sorting and pagination ─────────────────────────────────────────────────

  describe('sorting and pagination', () => {
    it('sorts soonest first by default, and newest first with sort=createdAt', async () => {
      const later = await createPublished({ name: 'In 20 days', startsInDays: 20 });
      const soon = await createPublished({ name: 'In 5 days', startsInDays: 5 });
      const middle = await createPublished({ name: 'In 10 days', startsInDays: 10 });

      // Fix the creation times so "newest" is unambiguous: later < soon < middle.
      for (const [minutesAgo, event] of [
        [3, later],
        [2, soon],
        [1, middle],
      ] as const) {
        await db
          .update(events)
          .set({ createdAt: new Date(Date.now() - minutesAgo * 60_000) })
          .where(eq(events.id, event.id));
      }

      const bySoonest = await discover().expect(200);
      const byNewest = await discover({ sort: 'createdAt' }).expect(200);

      expect(names(bySoonest.body)).toEqual(['In 5 days', 'In 10 days', 'In 20 days']);
      expect(names(byNewest.body)).toEqual(['In 10 days', 'In 5 days', 'In 20 days']);
    });

    it('paginates the results', async () => {
      await createPublished({ name: 'A', startsInDays: 5 });
      await createPublished({ name: 'B', startsInDays: 6 });
      await createPublished({ name: 'C', startsInDays: 7 });

      const page2 = await discover({ page: 2, pageSize: 2 }).expect(200);

      expect(names(page2.body)).toEqual(['C']);
      expect(page2.body.meta).toEqual({ page: 2, pageSize: 2, total: 3 });
    });
  });

  // ── Filters ────────────────────────────────────────────────────────────────

  describe('filters', () => {
    it('searches the name, ignoring letter case', async () => {
      await createPublished({ name: 'Jazz Night' });
      await createPublished({ name: 'Tech Summit' });

      const response = await discover({ q: 'JAZZ' }).expect(200);

      expect(names(response.body)).toEqual(['Jazz Night']);
    });

    it('matches % and _ in the search literally', async () => {
      await createPublished({ name: '100% Comedy', startsInDays: 5 });
      await createPublished({ name: 'Comedy Club', startsInDays: 6 });
      await createPublished({ name: 'Late_Show', startsInDays: 7 });
      await createPublished({ name: 'Late Show', startsInDays: 8 });

      const percent = await discover({ q: '%' }).expect(200);
      const underscore = await discover({ q: '_' }).expect(200);

      expect(names(percent.body)).toEqual(['100% Comedy']);
      expect(names(underscore.body)).toEqual(['Late_Show']);
    });

    it('filters by city, ignoring letter case', async () => {
      await createPublished({ name: 'In Ramallah', city: 'Ramallah' });
      await createPublished({ name: 'In Nablus', city: 'Nablus' });

      const response = await discover({ city: 'ramallah' }).expect(200);

      expect(names(response.body)).toEqual(['In Ramallah']);
    });

    it('filters by start date range', async () => {
      await createPublished({ name: 'In 5 days', startsInDays: 5 });
      await createPublished({ name: 'In 10 days', startsInDays: 10 });
      await createPublished({ name: 'In 20 days', startsInDays: 20 });

      const response = await discover({
        from: daysFromNow(8).toISOString(),
        to: daysFromNow(15).toISOString(),
      }).expect(200);

      expect(names(response.body)).toEqual(['In 10 days']);
    });

    it('filters by currency', async () => {
      await createPublished({ name: 'Priced in first', currency: CURRENCY });
      await createPublished({ name: 'Priced in second', currency: OTHER_CURRENCY });

      const response = await discover({ currency: OTHER_CURRENCY }).expect(200);

      expect(names(response.body)).toEqual(['Priced in second']);
    });

    it('filters by price: any visible ticket type in the range counts', async () => {
      await createPublished({ name: 'Cheap', prices: [3000], startsInDays: 5 });
      await createPublished({ name: 'Expensive', prices: [8000], startsInDays: 6 });
      await createPublished({ name: 'Both', prices: [3000, 12_000], startsInDays: 7 });

      const response = await discover({
        currency: CURRENCY,
        minPrice: 2000,
        maxPrice: 5000,
      }).expect(200);

      expect(names(response.body)).toEqual(['Cheap', 'Both']);
    });

    it('lists and counts an event once, however many ticket types match', async () => {
      await createPublished({ prices: [1000, 2000, 3000] });

      const response = await discover({ currency: CURRENCY, maxPrice: 5000 }).expect(200);

      expect(response.body.data).toHaveLength(1);
      expect(response.body.meta.total).toBe(1);
    });

    it('ignores hidden ticket types when filtering by price', async () => {
      await createPublished({ prices: [9000], hiddenPrices: [0] });

      const response = await discover({ currency: CURRENCY, maxPrice: 500 }).expect(200);

      expect(response.body).toEqual({ data: [], meta: { page: 1, pageSize: 10, total: 0 } });
    });

    it('combines filters', async () => {
      await createPublished({ name: 'Ramallah cheap', city: 'Ramallah', prices: [2000] });
      await createPublished({ name: 'Ramallah pricey', city: 'Ramallah', prices: [9000] });
      await createPublished({ name: 'Nablus cheap', city: 'Nablus', prices: [2000] });

      const response = await discover({
        city: 'Ramallah',
        currency: CURRENCY,
        maxPrice: 5000,
      }).expect(200);

      expect(names(response.body)).toEqual(['Ramallah cheap']);
    });
  });

  // ── Validation ─────────────────────────────────────────────────────────────

  describe('validation', () => {
    it.each([
      {
        name: '"to" before "from"',
        query: { from: daysFromNow(10).toISOString(), to: daysFromNow(5).toISOString() },
        field: 'to',
      },
      {
        name: 'minPrice above maxPrice',
        query: { currency: CURRENCY, minPrice: 5000, maxPrice: 1000 },
        field: 'maxPrice',
      },
      { name: 'a price filter without a currency', query: { maxPrice: 1000 }, field: 'currency' },
      { name: 'an unknown sort', query: { sort: 'price' }, field: 'sort' },
      { name: 'a blank search', query: { q: '   ' }, field: 'q' },
    ])('rejects $name', async ({ query, field }) => {
      const response = await discover(query).expect(400);

      expect(response.body.error.code).toBe(ErrorCode.VALIDATION_FAILED);
      expect(
        response.body.error.details.map((detail: { field: string }) => detail.field),
      ).toContain(field);
    });
  });
});
