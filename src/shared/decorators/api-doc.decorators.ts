import { applyDecorators } from '@nestjs/common';
import { ApiCookieAuth, ApiResponse } from '@nestjs/swagger';
import { errorResponseFor, ErrorCode, messageByCode, statusByCode } from '../errors/index.js';

export const ApiErrorResponse = (code: ErrorCode) =>
  ApiResponse({
    status: statusByCode[code],
    description: `${code}: ${messageByCode[code]}`,
    standardSchema: errorResponseFor(code),
  });

export const ApiSessionRequired = () =>
  applyDecorators(ApiCookieAuth(), ApiErrorResponse(ErrorCode.UNAUTHENTICATED));
