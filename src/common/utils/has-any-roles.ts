import type { InternalUser, Role } from '../../users/user.types.js';

export const hasAnyRoles = (user: InternalUser, roles: readonly Role[]) =>
  roles.some((role) => user.roles.includes(role));
