import { Injectable } from '@nestjs/common';
import { EventsRepository } from './event.repository.js';
import type { CreateEventInput, EditEventInput, EventRow, InternalEvent } from './event.types.js';
import { AuthorizationService } from '@nestjs/authorization';
import { EventPolicy } from './event.policy.js';
import type { InternalUser } from '../users/user.types.js';
import { AppError } from '../common/errors/app.error.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import { canTransition, effectiveStatus } from './event.status.js';
import { TicketTypesRepository } from './ticket-types/ticket-type.repository.js';
import type { PageResult, PaginationQuery } from '../common/pagination/pagination.types.js';
import type { DiscoverEventsQuery } from './event.query.js';
import type { UploadSignature } from '../images/upload-signature.response.js';
import { ImagesService } from '../images/images.service.js';
import { eventImagesFolder } from './event-images.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly authorization: AuthorizationService,
    private readonly imagesService: ImagesService,
  ) {}

  async getEditableEvent(eventId: string, user: InternalUser): Promise<InternalEvent> {
    const event = await this.eventsRepository.findById(eventId);

    const canViewEvent =
      !!event && (await this.authorization.can(EventPolicy, 'view', user, event));

    if (!event || !canViewEvent) throw new AppError(ErrorCode.NOT_FOUND);

    const canEditEvent = await this.authorization.can(EventPolicy, 'edit', user, event);

    if (!canEditEvent) throw new AppError(ErrorCode.FORBIDDEN);

    const eventStatus = effectiveStatus(event);

    if (eventStatus === 'cancelled' || eventStatus === 'ended') {
      throw new AppError(ErrorCode.EVENT_NOT_EDITABLE);
    }

    return event;
  }

  async create(organizerId: string, input: CreateEventInput): Promise<InternalEvent> {
    const createdEvent = await this.eventsRepository.create(organizerId, input);

    return createdEvent;
  }

  async edit(eventId: string, user: InternalUser, input: EditEventInput): Promise<InternalEvent> {
    const event = await this.getEditableEvent(eventId, user);

    const startDate = input.startDate ?? event.startDate;
    const endDate = input.endDate ?? event.endDate;

    if (endDate <= startDate) {
      throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
        { field: 'endDate', message: 'Must be after the start date.' },
      ]);
    }

    if (input.startDate) {
      const latestSalesEnd = await this.ticketTypesRepository.findLatestSalesEnd(eventId);

      if (latestSalesEnd && startDate < latestSalesEnd) {
        throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
          {
            field: 'startDate',
            message: 'Some ticket types are on sale after this time; change their sales end first.',
          },
        ]);
      }
    }

    if (input.images) {
      const folder = eventImagesFolder(eventId);

      if (!input.images.every((publicId) => this.imagesService.isInFolder(publicId, folder))) {
        throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
          { field: 'images', message: "Every image must belong to this event's folder." },
        ]);
      }
    }

    return this.eventsRepository.edit(eventId, input);
  }

  async publish(eventId: string, user: InternalUser): Promise<InternalEvent> {
    const event = await this.getEditableEvent(eventId, user);

    if (!canTransition(effectiveStatus(event), 'published')) {
      throw new AppError(ErrorCode.EVENT_ALREADY_PUBLISHED);
    }

    if (event.startDate <= new Date()) {
      throw new AppError(ErrorCode.EVENT_ALREADY_STARTED);
    }

    if (!(await this.ticketTypesRepository.hasVisibleTicketTypes(eventId))) {
      throw new AppError(ErrorCode.EVENT_HAS_NO_TICKET_TYPES);
    }

    const published = await this.eventsRepository.changeStatus(eventId, 'draft', 'published');

    if (!published) throw new AppError(ErrorCode.EVENT_ALREADY_PUBLISHED);

    return published;
  }

  async cancel(eventId: string, user: InternalUser): Promise<InternalEvent> {
    const event = await this.getEditableEvent(eventId, user);

    if (!canTransition(effectiveStatus(event), 'cancelled')) {
      throw new AppError(ErrorCode.EVENT_NOT_PUBLISHED);
    }

    const cancelled = await this.eventsRepository.changeStatus(eventId, 'published', 'cancelled');

    if (!cancelled) throw new AppError(ErrorCode.EVENT_NOT_EDITABLE);

    return cancelled;
  }

  async listOrganizerEvents(
    organizer: InternalUser,
    pagination: PaginationQuery,
  ): Promise<PageResult<EventRow>> {
    return await this.eventsRepository.listByOrganizer(organizer.id, pagination);
  }

  async discoverEvents(query: DiscoverEventsQuery): Promise<PageResult<EventRow>> {
    return await this.eventsRepository.discover(query);
  }

  async signImageUpload(eventId: string, user: InternalUser): Promise<UploadSignature> {
    const event = await this.getEditableEvent(eventId, user);
    return this.imagesService.signUpload(eventImagesFolder(event.id));
  }

  async getById(eventId: string, user: InternalUser | null): Promise<InternalEvent> {
    const event = await this.eventsRepository.findById(eventId);

    if (!event) {
      throw new AppError(ErrorCode.NOT_FOUND);
    }

    const canView = await this.authorization.can(EventPolicy, 'view', user, event);
    // A hidden event looks like a missing event.
    if (!canView) {
      throw new AppError(ErrorCode.NOT_FOUND);
    }

    return event;
  }
}
