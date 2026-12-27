const DAY_MS = 24 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

export const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * MINUTE_MS);

export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY_MS);
export const daysAgo = (days: number) => daysFromNow(-days);
