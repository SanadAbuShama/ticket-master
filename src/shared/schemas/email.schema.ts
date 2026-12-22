import { z } from 'zod';
import { normalizeEmail } from '../utils/index.js';

export const emailSchema = z.string().transform(normalizeEmail).pipe(z.email());
