import { Injectable } from '@nestjs/common';
import { ImagesService } from '../images/index.js';
import { toEventResponse, toEventSummary } from './event.mapper.js';
import type { EventResponse, EventSummary, EventSummaryPage } from './dto/index.js';
import { toPaginated, type PageResult, type PaginationQuery } from '../shared/index.js';
import type { EventRow, EventRowWithOrganizer } from './event.types.js';

const EVENT_PAGE_IMAGE_WIDTH = 1200;
const EVENT_CARD_IMAGE_WIDTH = 600;

@Injectable()
export class EventPresenter {
  constructor(private readonly imagesService: ImagesService) {}

  toResponse(event: EventRowWithOrganizer): EventResponse {
    return toEventResponse(event, (publicId) =>
      this.imagesService.buildImageUrl(publicId, { width: EVENT_PAGE_IMAGE_WIDTH }),
    );
  }

  toSummary(event: EventRow): EventSummary {
    return toEventSummary(event, (publicId) =>
      this.imagesService.buildImageUrl(publicId, { width: EVENT_CARD_IMAGE_WIDTH }),
    );
  }

  toSummaryPage(
    { items, total }: PageResult<EventRow>,
    pagination: PaginationQuery,
  ): EventSummaryPage {
    return toPaginated(
      items.map((item) => this.toSummary(item)),
      pagination,
      total,
    );
  }
}
