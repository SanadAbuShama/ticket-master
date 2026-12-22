import type { UserResponse } from './dto/index.js';
import type { InternalUser } from './user.types.js';

export const toUserResponse = (user: InternalUser): UserResponse => ({
  id: user.id,
  name: user.name,
  email: user.email,
  roles: user.roles,
});
