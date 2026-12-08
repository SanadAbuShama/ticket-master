import { Policy } from '@nestjs/authorization';
import type { InternalUser } from '../users/user.types.js';
import type { InternalEvent } from './event.types.js';
import { hasAnyRoles } from '../common/utils/has-any-roles.js';

@Policy()
export class EventPolicy {
  create(user: InternalUser | null): boolean {
    if (!user) return false;

    return hasAnyRoles(user, ['organizer']);
  }

  view(user: InternalUser | null, event: InternalEvent): boolean {
    if (event.status !== 'draft') {
      return true;
    }

    return !!user && (hasAnyRoles(user, ['admin']) || user.id === event.organizer.id);
  }

  edit(user: InternalUser | null, event: InternalEvent): boolean {
    return !!user && (hasAnyRoles(user, ['admin']) || user.id === event.organizer.id);
  }
}
