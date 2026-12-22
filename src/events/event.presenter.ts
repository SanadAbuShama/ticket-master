import { Injectable } from '@nestjs/common';
import { ImagesService } from '../images/images.service.js';
import { toEventResponse, toEventSummary } from './event.mapper.js';
import type { EventResponse, EventSummary } from './event.response.js';
import type { EventRow, InternalEvent } from './event.types.js';

const EVENT_PAGE_IMAGE_WIDTH = 1200;
const EVENT_CARD_IMAGE_WIDTH = 600;

@Injectable()
export class EventPresenter {
  constructor(private readonly imagesService: ImagesService) {}

  toResponse(event: InternalEvent): EventResponse {
    return toEventResponse(event, (publicId) =>
      this.imagesService.buildImageUrl(publicId, { width: EVENT_PAGE_IMAGE_WIDTH }),
    );
  }

  toSummary(event: EventRow): EventSummary {
    return toEventSummary(event, (publicId) =>
      this.imagesService.buildImageUrl(publicId, { width: EVENT_CARD_IMAGE_WIDTH }),
    );
  }
}
