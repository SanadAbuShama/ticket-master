import { AppError } from '../../common/errors/app.error.js';
import { ErrorCode } from '../../common/errors/error.codes.js';
import type { InternalEvent } from '../event.types.js';

export const SALES_END_AFTER_START_MESSAGE = 'Must be after the sales start.';
export const PER_ORDER_LIMIT_MESSAGE = 'Must not be more than the capacity.';

export const salesEndAfterStart = (e: { salesStart?: Date; salesEnd?: Date }) =>
  !e.salesStart || !e.salesEnd || e.salesEnd > e.salesStart;

export const perOrderLimitWithinCapacity = (e: { perOrderLimit?: number; capacity?: number }) =>
  e.perOrderLimit === undefined || e.capacity === undefined || e.perOrderLimit <= e.capacity;

export function assertTicketTypeIsValid(
  ticketType: { salesStart: Date; salesEnd: Date; capacity: number; perOrderLimit?: number },
  event: InternalEvent,
) {
  if (!salesEndAfterStart(ticketType)) {
    throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
      { field: 'salesEnd', message: SALES_END_AFTER_START_MESSAGE },
    ]);
  }

  if (ticketType.salesEnd > event.startDate)
    throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
      { field: 'salesEnd', message: 'Must not be after the event starts.' },
    ]);

  if (!perOrderLimitWithinCapacity(ticketType)) {
    throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
      { field: 'perOrderLimit', message: PER_ORDER_LIMIT_MESSAGE },
    ]);
  }
}
