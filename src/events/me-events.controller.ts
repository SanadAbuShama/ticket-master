import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type EventSummaryPage, eventSummaryPageSchema } from './dto/index.js';
import {
  ApiErrorResponse,
  ApiSessionRequired,
  ErrorCode,
  paginationQuerySchema,
  type PaginationQuery,
} from '../shared/index.js';
import { EventsService } from './events.service.js';
import { CurrentUser } from '@nestjs/authentication';
import type { InternalUser } from '../users/index.js';
import { EventPresenter } from './event.presenter.js';

@ApiTags('Events')
@Controller('me')
export class MeEventsController {
  constructor(
    private readonly eventsService: EventsService,
    private readonly eventPresenter: EventPresenter,
  ) {}

  @Can.Anyone()
  @ApiOkResponse({
    description: 'My events',
    standardSchema: eventSummaryPageSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiSessionRequired()
  @Get('events')
  async listOrganizerEvents(
    @CurrentUser() user: InternalUser,
    @Query({ schema: paginationQuerySchema }) pagination: PaginationQuery,
  ): Promise<EventSummaryPage> {
    const page = await this.eventsService.listOrganizerEvents(user, pagination);

    return this.eventPresenter.toSummaryPage(page, pagination);
  }
}
