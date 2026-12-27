import type { TicketTypeRow } from '../events/index.js';
import { AppError, ErrorCode } from '../shared/index.js';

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
