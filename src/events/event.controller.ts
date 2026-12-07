import { Can } from '@nestjs/authorization';
import { Body, Controller, Post } from '@nestjs/common';
import { EventPolicy } from './event.policy.js';
import { ApiCreatedResponse } from '@nestjs/swagger';
import { type EventResponse, eventResponseSchema } from './event.response.js';
import { ApiErrorResponse, ApiSessionRequired } from '../common/decorators/api.doc.decorators.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import { type CreateEventRequest, createEventRequestSchema } from './event.request.js';
import { EventsService } from './event.service.js';
import { CurrentUser } from '@nestjs/authentication';
import type { InternalUser } from '../users/user.types.js';
import { toEventResponse } from './event.mapper.js';

@Controller('events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Can(EventPolicy, 'create')
  @ApiCreatedResponse({
    description: 'The new Event',
    standardSchema: eventResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiSessionRequired()
  @Post()
  async createEvent(
    @CurrentUser() user: InternalUser,
    @Body({ schema: createEventRequestSchema }) body: CreateEventRequest,
  ): Promise<EventResponse> {
    return toEventResponse(await this.eventsService.create(user.id, body));
  }
}
