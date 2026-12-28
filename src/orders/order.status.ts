import type { ORDER_STATUSES } from '../database/index.js';
import type { OrderRow } from './order.types.js';

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const effectiveOrderStatus = (
  order: Pick<OrderRow, 'status' | 'expiresAt'>,
  now = new Date(),
): OrderStatus =>
  order.status === 'pending_payment' && order.expiresAt <= now ? 'expired' : order.status;
