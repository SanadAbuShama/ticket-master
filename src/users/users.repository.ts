import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { and, eq } from 'drizzle-orm';
import {
  requireRow,
  normalizeEmail,
  AppError,
  ErrorCode,
  isUniqueViolation,
} from '../shared/index.js';
import type { InternalUser, Role, UserRow } from './user.types.js';
import { users } from '../database/index.js';

@Injectable()
export class UsersRepository {
  constructor(@InjectDrizzle() private readonly db: NodePgDatabase) {}

  async create(
    email: string,
    {
      passwordHash,
      emailVerified = false,
      name,
      roles,
    }: { name: string; passwordHash: string; roles: Role[]; emailVerified?: boolean },
  ): Promise<InternalUser> {
    try {
      const [createdUserRow] = await this.db
        .insert(users)
        .values({ name, email: normalizeEmail(email), emailVerified, passwordHash, roles })
        .returning();

      return toUser(requireRow(createdUserRow, 'Insert returned no row'));
    } catch (error) {
      throw toEmailError(error);
    }
  }

  async findById(id: string): Promise<InternalUser | null> {
    const [userRow] = await this.db.select().from(users).where(eq(users.id, id));

    return userRow ? toUser(userRow) : null;
  }

  async findActiveById(id: string): Promise<InternalUser | null> {
    const [userRow] = await this.db
      .select()
      .from(users)
      .where(and(eq(users.id, id), eq(users.status, 'active')));

    return userRow ? toUser(userRow) : null;
  }

  async findByEmail(email: string): Promise<InternalUser | null> {
    const userRow = await this.findRow(email);

    return userRow ? toUser(userRow) : null;
  }

  async findCredentials(
    email: string,
  ): Promise<{ user: InternalUser; passwordHash: string | null } | null> {
    const userRow = await this.findRow(email);

    return userRow?.status === 'active'
      ? { user: toUser(userRow), passwordHash: userRow.passwordHash }
      : null;
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.db.update(users).set({ passwordHash }).where(eq(users.id, id));
  }

  async updateEmail(id: string, email: string): Promise<InternalUser | null> {
    try {
      const [updatedRow] = await this.db
        .update(users)
        .set({ email: normalizeEmail(email), emailVerified: false })
        .where(eq(users.id, id))
        .returning();

      return updatedRow ? toUser(updatedRow) : null;
    } catch (error) {
      throw toEmailError(error);
    }
  }

  private async findRow(email: string): Promise<UserRow | null> {
    const normalizedEmail = normalizeEmail(email);

    const [userRow] = await this.db.select().from(users).where(eq(users.email, normalizedEmail));

    return userRow ? userRow : null;
  }
}

const toEmailError = (error: unknown) =>
  isUniqueViolation(error, 'users_email_key') ? new AppError(ErrorCode.EMAIL_TAKEN) : error;

const toUser = ({ id, email, name, emailVerified, roles }: UserRow): InternalUser => ({
  id,
  name,
  email,
  emailVerified,
  roles,
});
