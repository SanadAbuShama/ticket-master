import { Policy } from '@nestjs/authorization';
import { type InternalUser, hasAnyRoles } from '../users/index.js';
import type { OrderRow } from './order.types.js';

@Policy()
export class OrderPolicy {
  create(user: InternalUser | null): boolean {
    return user !== null;
  }

  view(user: InternalUser | null, order: Pick<OrderRow, 'userId'>): boolean {
    if (!user) {
      return false;
    }

    return hasAnyRoles(user, ['admin']) || order.userId === user.id;
  }

  manage(user: InternalUser | null, order: Pick<OrderRow, 'userId'>): boolean {
    if (!user) {
      return false;
    }

    return order.userId === user.id;
  }
}
