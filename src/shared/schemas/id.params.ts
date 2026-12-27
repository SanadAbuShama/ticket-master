import { z } from 'zod';

export const idParamSchema = z.object({ id: z.uuid() });

export type IDParam = z.infer<typeof idParamSchema>;
