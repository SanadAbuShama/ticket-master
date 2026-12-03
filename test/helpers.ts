import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { appOptions, configureApp } from '../src/app.setup.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
export const daysAgo = (days: number) => daysFromNow(-days);

export async function createTestApp(): Promise<INestApplication> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication(appOptions);
  configureApp(app);
  await app.init();
  return app;
}

type SignUpBody = {
  name?: string;
  email?: string;
  password?: string;
  role?: 'attendee' | 'organizer';
};

type SignedUpUser = { id: string; name: string; email: string; roles: string[] };

/** Signs up a user (Sara, an attendee, unless overridden) and returns their session cookie and profile. */
export async function signUp(app: INestApplication, overrides: SignUpBody = {}) {
  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/sign-up')
    .send({ name: 'Sara', email: 'sara@mail.com', password: 'a-long-password-123', ...overrides })
    .expect(201);

  return {
    cookie: response.headers['set-cookie'] as unknown as string[],
    user: response.body as SignedUpUser,
  };
}
