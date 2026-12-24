import { pgEnum } from 'drizzle-orm/pg-core';
import { SUPPORTED_CURRENCIES } from '../../shared/index.js';

export const currencies = pgEnum('currency', SUPPORTED_CURRENCIES);
