import type { PaginationQuery } from './pagination.types.js';

export const toLimitOffset = ({ page, pageSize }: PaginationQuery) => ({
  limit: pageSize,
  offset: (page - 1) * pageSize,
});

export const toPaginated = <T>(data: T[], { page, pageSize }: PaginationQuery, total: number) => ({
  data,
  meta: { page, pageSize, total },
});
