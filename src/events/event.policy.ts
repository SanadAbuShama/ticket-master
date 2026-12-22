import { Policy } from '@nestjs/authorization';
import { type InternalUser, hasAnyRoles } from '../users/index.js';
import type { InternalEvent } from './event.types.js';

const isAdminOrOrganizer = (user: InternalUser | null, event: InternalEvent) =>
  !!user && (hasAnyRoles(user, ['admin']) || user.id === event.organizer.id);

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

    return isAdminOrOrganizer(user, event);
  }

  edit(user: InternalUser | null, event: InternalEvent): boolean {
    return isAdminOrOrganizer(user, event);
  }
}
