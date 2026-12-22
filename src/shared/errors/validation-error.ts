import { AppError } from './app.error.js';
import { ErrorCode } from './error.codes.js';

export const validationFailed = (field: string, message: string) =>
  new AppError(ErrorCode.VALIDATION_FAILED, undefined, [{ field, message }]);
