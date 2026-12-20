import { z } from 'zod';
import { SUPPORTED_CURRENCIES } from '../common/enums/currencies.js';
import { isoDateTimeInput } from '../common/schemas/date.schema.js';
import { paginationQuerySchema } from '../common/pagination/pagination.types.js';

export const EVENT_SORT = ['startDate', 'createdAt'] as const;

const priceInput = z.coerce.number().int().min(0).max(100_000_000);

export const discoverEventsQuerySchema = paginationQuerySchema
  .extend({
    q: z.string().trim().min(1).max(200).optional(),
    city: z.string().trim().min(1).max(200).optional(),
    from: isoDateTimeInput.optional(),
    to: isoDateTimeInput.optional(),
    currency: z.enum(SUPPORTED_CURRENCIES).optional(),
    minPrice: priceInput.optional(),
    maxPrice: priceInput.optional(),
    sort: z.enum(EVENT_SORT).default('startDate'),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    message: 'Must not be before "from".',
    path: ['to'],
  })
  .refine(
    (query) =>
      query.minPrice === undefined ||
      query.maxPrice === undefined ||
      query.minPrice <= query.maxPrice,
    { message: 'Must not be less than minPrice.', path: ['maxPrice'] },
  )
  .refine(
    (query) => (query.minPrice === undefined && query.maxPrice === undefined) || query.currency,
    { message: 'Required when filtering by price.', path: ['currency'] },
  );

export type DiscoverEventsQuery = z.infer<typeof discoverEventsQuerySchema>;
