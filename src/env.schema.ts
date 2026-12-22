import { z } from 'zod';

export const EnvironmentVariablesSchema = z.object({
  DATABASE_URL: z.url(),
  NODE_ENV: z.enum(['development', 'staging', 'production', 'test']),
  PORT: z.coerce.number(),
  CLOUDINARY_API_KEY: z.string(),
  CLOUDINARY_API_SECRET: z.string(),
  CLOUDINARY_CLOUD_NAME: z.string(),
});

export type EnvironmentVariables = z.infer<typeof EnvironmentVariablesSchema>;
