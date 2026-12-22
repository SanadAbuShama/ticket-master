export const hasAtLeastOneField = (body: object) =>
  Object.values(body).some((value) => value !== undefined);

export const AT_LEAST_ONE_FIELD_ERROR = { message: 'Send at least one field to change.' };
