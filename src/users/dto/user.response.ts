import { z } from 'zod';
import { ROLES } from '../../database/index.js';

export const userResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
  roles: z.array(z.enum(ROLES)),
});

export type UserResponse = z.infer<typeof userResponseSchema>;
