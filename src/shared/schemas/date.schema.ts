import { z } from 'zod';

export const isoDateTimeString = z.iso.datetime({ offset: true });

export const isoDateTimeInput = isoDateTimeString.transform((value) => new Date(value));

export const futureDateTimeInput = isoDateTimeInput.refine((date) => date > new Date(), {
  message: 'Must be in the future.',
});
