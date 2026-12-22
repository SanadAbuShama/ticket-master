import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { appOptions, configureApp } from '../src/app.setup.js';
import { userResponseSchema } from '../src/users/index.js';
import { ImagesService } from '../src/images/index.js';
import { FakeImagesService } from './fake-images.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
export const daysAgo = (days: number) => daysFromNow(-days);

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ImagesService)
    .useClass(FakeImagesService)
    .compile();
  const app = moduleRef.createNestApplication(appOptions);
  configureApp(app);
  await app.init();
  return app;
}

export const SESSION_COOKIE_NAME = '__Host-sid';

export function findSessionCookie(setCookie: unknown): string | undefined {
  const cookies: unknown[] = Array.isArray(setCookie) ? setCookie : [];
  return cookies.find(
    (cookie): cookie is string =>
      typeof cookie === 'string' && cookie.startsWith(`${SESSION_COOKIE_NAME}=`),
  );
}

export function sessionTokenFrom(setCookie: unknown): string {
  const token = findSessionCookie(setCookie)?.split(';')[0]?.split('=')[1];
  if (!token) {
    throw new Error('Expected the response to set a session cookie');
  }
  return token;
}

type SignUpBody = {
  name?: string;
  email?: string;
  password?: string;
  role?: 'attendee' | 'organizer';
};

export function cookiesOf(response: { headers: Record<string, unknown> }): string[] {
  const header = response.headers['set-cookie'];
  if (
    !Array.isArray(header) ||
    !header.every((cookie): cookie is string => typeof cookie === 'string')
  ) {
    throw new Error('Expected the response to set cookies');
  }
  return header;
}

/** Signs up a user (Sara, an attendee, unless overridden) and returns their session cookie and profile. */
export async function signUp(app: INestApplication, overrides: SignUpBody = {}) {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-up')
    .send({ name: 'Sara', email: 'sara@mail.com', password: 'a-long-password-123', ...overrides })
    .expect(201);

  return {
    cookie: cookiesOf(response),
    user: userResponseSchema.parse(response.body),
  };
}

export const invalidFields = (body: { error: { details: { field: string }[] } }) =>
  body.error.details.map((detail) => detail.field);

export const names = (body: { data: { name: string }[] }) => body.data.map((event) => event.name);

export const withCookie = (req: request.Test, cookie?: string[]) =>
  cookie ? req.set('Cookie', cookie) : req;
