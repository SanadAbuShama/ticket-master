import type { users } from '../database/index.js';
import type { ROLES } from './users.constants.js';

export type Role = (typeof ROLES)[number];

export type UserRow = typeof users.$inferSelect;

export type InternalUser = Pick<UserRow, 'id' | 'name' | 'email' | 'emailVerified' | 'roles'>;
