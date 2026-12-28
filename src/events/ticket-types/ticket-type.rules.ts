import { AppError, ErrorCode, validationFailed } from '../../shared/index.js';
import type { EventRowWithOrganizer } from '../event.types.js';
import type { TicketTypeRow } from './ticket-type.types.js';

export const SALES_END_AFTER_START_MESSAGE = 'Must be after the sales start.';
export const PER_ORDER_LIMIT_MESSAGE = 'Must not be more than the capacity.';

export const salesEndAfterStart = (e: { salesStart?: Date; salesEnd?: Date }) =>
  !e.salesStart || !e.salesEnd || e.salesEnd > e.salesStart;

export const perOrderLimitWithinCapacity = (e: { perOrderLimit?: number; capacity?: number }) =>
  e.perOrderLimit === undefined || e.capacity === undefined || e.perOrderLimit <= e.capacity;

export function assertTicketTypeIsValid(
  ticketType: { salesStart: Date; salesEnd: Date; capacity: number; perOrderLimit?: number },
  event: EventRowWithOrganizer,
) {
  if (!salesEndAfterStart(ticketType)) {
    throw validationFailed('salesEnd', SALES_END_AFTER_START_MESSAGE);
  }

  if (ticketType.salesEnd > event.startDate)
    throw validationFailed('salesEnd', 'Must not be after the event starts.');

  if (!perOrderLimitWithinCapacity(ticketType)) {
    throw validationFailed('perOrderLimit', PER_ORDER_LIMIT_MESSAGE);
  }
}

export function assertLineAllowed(
  ticketType: Pick<TicketTypeRow, 'salesStart' | 'salesEnd' | 'perOrderLimit'>,
  quantity: number,
  field: string,
  now: Date = new Date(),
): void {
  if (now < ticketType.salesStart) {
    throw new AppError(ErrorCode.SALES_NOT_OPEN, undefined, [
      { field: `${field}.ticketTypeId`, message: 'Sales for this ticket type have not started' },
    ]);
  }

  if (now >= ticketType.salesEnd) {
    throw new AppError(ErrorCode.SALES_CLOSED, undefined, [
      { field: `${field}.ticketTypeId`, message: 'Sales for this ticket type have ended' },
    ]);
  }

  if (quantity > ticketType.perOrderLimit) {
    throw new AppError(ErrorCode.PER_ORDER_LIMIT_EXCEEDED, undefined, [
      {
        field: `${field}.quantity`,
        message: `At most ${ticketType.perOrderLimit} per order`,
        context: { limit: ticketType.perOrderLimit },
      },
    ]);
  }
}
