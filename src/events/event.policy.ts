import { Policy } from '@nestjs/authorization';
import { type InternalUser, hasAnyRoles } from '../users/index.js';
import type { EventRowWithOrganizer } from './event.types.js';

const isAdminOrOrganizer = (user: InternalUser | null, event: EventRowWithOrganizer) =>
  !!user && (hasAnyRoles(user, ['admin']) || user.id === event.organizer.id);

@Policy()
export class EventPolicy {
  create(user: InternalUser | null): boolean {
    if (!user) return false;

    return hasAnyRoles(user, ['organizer']);
  }

  view(user: InternalUser | null, event: EventRowWithOrganizer): boolean {
    if (event.status !== 'draft') {
      return true;
    }

    return isAdminOrOrganizer(user, event);
  }

  edit(user: InternalUser | null, event: EventRowWithOrganizer): boolean {
    return isAdminOrOrganizer(user, event);
  }
}
