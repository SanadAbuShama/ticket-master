import { Can } from '@nestjs/authorization';
import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { EventPolicy } from './event.policy.js';
import { ApiCreatedResponse, ApiOkResponse } from '@nestjs/swagger';
import {
  type EventResponse,
  eventResponseSchema,
  type EventSummaryPage,
  eventSummaryPageSchema,
} from './event.response.js';
import { ApiErrorResponse, ApiSessionRequired } from '../common/decorators/api.doc.decorators.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import {
  type CreateEventRequest,
  createEventRequestSchema,
  type EditEventRequest,
  editEventRequestSchema,
  type EventParams,
  eventParamsSchema,
} from './event.request.js';
import { EventsService } from './event.service.js';
import { Authenticate, CurrentUser, Public } from '@nestjs/authentication';
import type { InternalUser } from '../users/user.types.js';
import { toEventResponse, toEventSummary } from './event.mapper.js';
import { toPaginated } from '../common/pagination/utils.js';
import { discoverEventsQuerySchema, type DiscoverEventsQuery } from './event.query.js';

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

  @Authenticate({ optional: true })
  @Can.Anyone()
  @ApiOkResponse({
    description: 'The requested event',
    standardSchema: eventResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @Get(':id')
  async getEvent(
    @CurrentUser() user: InternalUser | null,
    @Param({ schema: eventParamsSchema }) { id }: EventParams,
  ): Promise<EventResponse> {
    const event = await this.eventsService.getById(id, user);

    return toEventResponse(event);
  }

  @Public()
  @ApiOkResponse({
    description: 'The list of events',
    standardSchema: eventSummaryPageSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @Get()
  async discover(
    @Query({ schema: discoverEventsQuerySchema }) query: DiscoverEventsQuery,
  ): Promise<EventSummaryPage> {
    const { items, total } = await this.eventsService.discoverEvents(query);

    const eventSummaries = items.map((item) => toEventSummary(item));

    return toPaginated(eventSummaries, query, total);
  }

  @Can.Anyone()
  @ApiOkResponse({
    description: 'The updated event',
    standardSchema: eventResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_EDITABLE)
  @ApiSessionRequired()
  @Patch(':id')
  async editEvent(
    @CurrentUser() user: InternalUser,
    @Body({ schema: editEventRequestSchema }) body: EditEventRequest,
    @Param({ schema: eventParamsSchema }) { id }: EventParams,
  ): Promise<EventResponse> {
    return toEventResponse(await this.eventsService.edit(id, user, body));
  }

  @Can.Anyone()
  @ApiOkResponse({
    description: 'The published event',
    standardSchema: eventResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_EDITABLE)
  @ApiErrorResponse(ErrorCode.EVENT_ALREADY_PUBLISHED)
  @ApiErrorResponse(ErrorCode.EVENT_ALREADY_STARTED)
  @ApiErrorResponse(ErrorCode.EVENT_HAS_NO_TICKET_TYPES)
  @ApiSessionRequired()
  @HttpCode(200)
  @Post(':id/publish')
  async publishEvent(
    @CurrentUser() user: InternalUser,
    @Param({ schema: eventParamsSchema }) { id }: EventParams,
  ): Promise<EventResponse> {
    return toEventResponse(await this.eventsService.publish(id, user));
  }

  @Can.Anyone()
  @ApiOkResponse({
    description: 'The cancelled event',
    standardSchema: eventResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_EDITABLE)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_PUBLISHED)
  @ApiSessionRequired()
  @HttpCode(200)
  @Post(':id/cancel')
  async cancelEvent(
    @CurrentUser() user: InternalUser,
    @Param({ schema: eventParamsSchema }) { id }: EventParams,
  ): Promise<EventResponse> {
    return toEventResponse(await this.eventsService.cancel(id, user));
  }
}
