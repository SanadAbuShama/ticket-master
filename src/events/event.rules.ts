export const END_AFTER_START_MESSAGE = 'Must be after the start date.';

export const endAfterStart = (e: { startDate?: Date; endDate?: Date }) =>
  !e.startDate || !e.endDate || e.endDate > e.startDate;
