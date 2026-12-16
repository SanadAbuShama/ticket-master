import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse } from '@nestjs/swagger';
import { eventSummaryPageSchema, type EventSummaryPage } from './event.response.js';
import { ApiErrorResponse, ApiSessionRequired } from '../common/decorators/api.doc.decorators.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import { EventsService } from './event.service.js';
import { CurrentUser } from '@nestjs/authentication';
import type { InternalUser } from '../users/user.types.js';
import { toEventSummary } from './event.mapper.js';
import {
  paginatedResponseOf,
  paginationQuerySchema,
  type PaginationQuery,
} from '../common/pagination/pagination.types.js';
import { toPaginated } from '../common/pagination/utils.js';

@Controller('me')
export class MeEventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Can.Anyone()
  @ApiOkResponse({
    description: 'My events',
    standardSchema: paginatedResponseOf(eventSummaryPageSchema),
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiSessionRequired()
  @Get('events')
  async listOrganizerEvents(
    @CurrentUser() user: InternalUser,
    @Query({ schema: paginationQuerySchema }) pagination: PaginationQuery,
  ): Promise<EventSummaryPage> {
    const { items: events, total } = await this.eventsService.listOrganizerEvents(user, pagination);

    const eventSummaries = events.map((event) => toEventSummary(event));

    return toPaginated(eventSummaries, pagination, total);
  }
}
