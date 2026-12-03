import { Policy } from '@nestjs/authorization';
import type { InternalUser, Role } from '../users/user.types.js';

export const hasAnyRoles = (user: InternalUser, roles: readonly Role[]) =>
  roles.some((role) => user.roles.includes(role));

@Policy()
export class EventPolicy {
  create(user: InternalUser | null): boolean {
    if (!user) return false;

    return hasAnyRoles(user, ['organizer']);
  }
}
