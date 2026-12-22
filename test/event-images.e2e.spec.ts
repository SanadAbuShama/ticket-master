import type { INestApplication } from '@nestjs/common';
import { getDrizzleToken } from '@nestjs/drizzle';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { events } from '../src/database/schema/index.js';
import { ErrorCode } from '../src/common/errors/error.codes.js';
import { SUPPORTED_CURRENCIES } from '../src/common/enums/currencies.js';
import { createTestApp, daysFromNow, signUp } from './helpers.js';
import { FAKE_IMAGE_BASE_URL } from './fake-images.service.js';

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

const imageIds = (eventId: string, ...names: string[]) =>
  names.map((name) => `events/${eventId}/${name}`);

const invalidFields = (body: { error: { details: { field: string }[] } }) =>
  body.error.details.map((detail) => detail.field);

describe('Event images (e2e)', () => {
  let app: INestApplication;
  let db: NodePgDatabase;

  // ── Helpers ────────────────────────────────────────────────────────────────

  const signImageUpload = (eventId: string, cookie?: string[]) => {
    const req = request(app.getHttpServer()).post(
      `/api/v1/events/${eventId}/images/upload-signature`,
    );
    return cookie ? req.set('Cookie', cookie) : req;
  };

  const editEvent = (eventId: string, cookie: string[]) =>
    request(app.getHttpServer()).patch(`/api/v1/events/${eventId}`).set('Cookie', cookie);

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

  const imagesInDb = async (eventId: string) =>
    (await db.select().from(events).where(eq(events.id, eventId)))[0]?.images;

  beforeAll(async () => {
    app = await createTestApp(); // ImagesService is replaced by FakeImagesService in there
    db = app.get(getDrizzleToken());
  });

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE users CASCADE`);
  });

  afterAll(async () => {
    await app?.close();
  });

  // ── Signing uploads ────────────────────────────────────────────────────────

  describe('POST /api/v1/events/:id/images/upload-signature', () => {
    it("gives the owner a signature for this event's folder only", async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      const response = await signImageUpload(event.id, cookie).expect(200);

      expect(response.body).toEqual({
        signature: expect.any(String),
        apiKey: expect.any(String),
        cloudName: expect.any(String),
        timestamp: expect.any(Number),
        assetFolder: `events/${event.id}`,
        publicIdPrefix: `events/${event.id}`,
        allowedFormats: expect.any(String),
      });
    });

    it("hides another organizer's draft with a 404", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createEvent(omarCookie);
      const { cookie: linaCookie } = await signUpLina();

      const response = await signImageUpload(event.id, linaCookie).expect(404);

      expect(response.body.error.code).toBe(ErrorCode.NOT_FOUND);
    });

    it("forbids signing uploads for another organizer's published event", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const event = await createEvent(omarCookie);
      await db.update(events).set({ status: 'published' }).where(eq(events.id, event.id));
      const { cookie: linaCookie } = await signUpLina();

      const response = await signImageUpload(event.id, linaCookie).expect(403);

      expect(response.body.error.code).toBe(ErrorCode.FORBIDDEN);
    });

    it('refuses a cancelled event', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      await db.update(events).set({ status: 'cancelled' }).where(eq(events.id, event.id));

      const response = await signImageUpload(event.id, cookie).expect(409);

      expect(response.body.error.code).toBe(ErrorCode.EVENT_NOT_EDITABLE);
    });

    it('rejects a request without a session', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      const response = await signImageUpload(event.id).expect(401);

      expect(response.body.error.code).toBe(ErrorCode.UNAUTHENTICATED);
    });
  });

  // ── Saving the list ────────────────────────────────────────────────────────

  describe('PATCH /api/v1/events/:id with images', () => {
    it('saves the images in the order given and returns their URLs', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ids = imageIds(event.id, 'stage', 'crowd', 'poster');

      const response = await editEvent(event.id, cookie).send({ images: ids }).expect(200);

      expect(response.body.images).toEqual(
        ids.map((id) => ({ id, url: `${FAKE_IMAGE_BASE_URL}/${id}` })),
      );
      expect(await imagesInDb(event.id)).toEqual(ids); // IDs are stored, not URLs
    });

    it('shows the images when the event is read back', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ids = imageIds(event.id, 'stage');
      await editEvent(event.id, cookie).send({ images: ids }).expect(200);

      const response = await request(app.getHttpServer())
        .get(`/api/v1/events/${event.id}`)
        .set('Cookie', cookie)
        .expect(200);

      expect(response.body.images).toEqual([
        { id: ids[0], url: `${FAKE_IMAGE_BASE_URL}/${ids[0]}` },
      ]);
    });

    it("rejects an image from another event's folder", async () => {
      const { cookie: omarCookie } = await signUpOrganizer();
      const omarsEvent = await createEvent(omarCookie);
      const { cookie: linaCookie } = await signUpLina();
      const linasEvent = await createEvent(linaCookie);

      const response = await editEvent(omarsEvent.id, omarCookie)
        .send({
          images: [...imageIds(omarsEvent.id, 'stage'), ...imageIds(linasEvent.id, 'poster')],
        })
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['images']);
      expect(await imagesInDb(omarsEvent.id)).toEqual([]);
    });

    it('rejects a folder that only starts with the same characters', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);

      // "events/<id>-other/..." is not inside "events/<id>/".
      const response = await editEvent(event.id, cookie)
        .send({ images: [`events/${event.id}-other/photo`] })
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['images']);
    });

    it('rejects duplicate images', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const [stage] = imageIds(event.id, 'stage');

      const response = await editEvent(event.id, cookie)
        .send({ images: [stage, stage] })
        .expect(400);

      expect(invalidFields(response.body)).toEqual(['images']);
    });

    it('rejects more than 10 images', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const eleven = imageIds(event.id, ...Array.from({ length: 11 }, (_, i) => `photo-${i}`));

      const response = await editEvent(event.id, cookie).send({ images: eleven }).expect(400);

      expect(invalidFields(response.body)).toEqual(['images']);
    });

    it('removes every image when sent an empty list', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      await editEvent(event.id, cookie)
        .send({ images: imageIds(event.id, 'stage') })
        .expect(200);

      const response = await editEvent(event.id, cookie).send({ images: [] }).expect(200);

      expect(response.body.images).toEqual([]);
      expect(await imagesInDb(event.id)).toEqual([]);
    });

    it('keeps the images when other fields are edited', async () => {
      const { cookie } = await signUpOrganizer();
      const event = await createEvent(cookie);
      const ids = imageIds(event.id, 'stage', 'crowd');
      await editEvent(event.id, cookie).send({ images: ids }).expect(200);

      await editEvent(event.id, cookie).send({ name: 'Renamed Summit' }).expect(200);

      expect(await imagesInDb(event.id)).toEqual(ids);
    });
  });
});
