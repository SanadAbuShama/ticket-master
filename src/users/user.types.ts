import type { ROLES, users } from '../database/index.js';

export type Role = (typeof ROLES)[number];

export type UserRow = typeof users.$inferSelect;

export type InternalUser = Pick<UserRow, 'id' | 'name' | 'email' | 'emailVerified' | 'roles'>;
