import { AppError, ErrorCode } from '../shared/index.js';
import type { EventRowWithOrganizer } from './event.types.js';

export const END_AFTER_START_MESSAGE = 'Must be after the start date.';

export const endAfterStart = (e: { startDate?: Date; endDate?: Date }) =>
  !e.startDate || !e.endDate || e.endDate > e.startDate;

export function assertEventOnSale(
  event: Pick<EventRowWithOrganizer, 'status' | 'startDate'>,
  now: Date = new Date(),
): void {
  if (event.status !== 'published') {
    throw new AppError(ErrorCode.EVENT_NOT_PUBLISHED);
  }

  if (event.startDate <= now) {
    throw new AppError(ErrorCode.EVENT_ALREADY_STARTED);
  }
}
