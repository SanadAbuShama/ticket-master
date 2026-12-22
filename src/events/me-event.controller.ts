import { Can } from '@nestjs/authorization';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { type EventSummaryPage, eventSummaryPageSchema } from './event.response.js';
import { ApiErrorResponse, ApiSessionRequired } from '../common/decorators/api.doc.decorators.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import { EventsService } from './event.service.js';
import { CurrentUser } from '@nestjs/authentication';
import type { InternalUser } from '../users/user.types.js';
import {
  paginationQuerySchema,
  type PaginationQuery,
} from '../common/pagination/pagination.types.js';
import { toPaginated } from '../common/pagination/utils.js';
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
    const { items, total } = await this.eventsService.listOrganizerEvents(user, pagination);

    return toPaginated(
      items.map((item) => this.eventPresenter.toSummary(item)),
      pagination,
      total,
    );
  }
}
