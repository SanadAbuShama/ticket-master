import { Injectable } from '@nestjs/common';
import { AuthorizationService } from '@nestjs/authorization';
import { END_AFTER_START_MESSAGE } from './event.rules.js';
import { EventsRepository } from './events.repository.js';
import type {
  CreateEventInput,
  EditEventInput,
  EventRow,
  EventRowWithOrganizer,
} from './event.types.js';
import { EventPolicy } from './event.policy.js';
import type { InternalUser } from '../users/index.js';
import {
  AppError,
  validationFailed,
  ErrorCode,
  type PageResult,
  type PaginationQuery,
} from '../shared/index.js';
import { canTransition, effectiveEventStatus } from './event.status.js';
import { TicketTypesRepository } from './ticket-types/ticket-types.repository.js';
import type { DiscoverEventsQuery } from './dto/index.js';
import { type UploadSignature, ImagesService } from '../images/index.js';
import { eventImagesFolder } from './event-images.utils.js';
import type { Executor } from '../database/database.types.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly authorization: AuthorizationService,
    private readonly imagesService: ImagesService,
  ) {}

  async getEditableEvent(eventId: string, user: InternalUser): Promise<EventRowWithOrganizer> {
    const event = await this.eventsRepository.findById(eventId);

    const canViewEvent =
      !!event && (await this.authorization.can(EventPolicy, 'view', user, event));

    if (!event || !canViewEvent) throw new AppError(ErrorCode.NOT_FOUND);

    const canEditEvent = await this.authorization.can(EventPolicy, 'edit', user, event);

    if (!canEditEvent) throw new AppError(ErrorCode.FORBIDDEN);

    const eventStatus = effectiveEventStatus(event);

    if (eventStatus === 'cancelled' || eventStatus === 'ended') {
      throw new AppError(ErrorCode.EVENT_NOT_EDITABLE);
    }

    return event;
  }

  async create(organizerId: string, input: CreateEventInput): Promise<EventRowWithOrganizer> {
    const createdEvent = await this.eventsRepository.create(organizerId, input);

    return createdEvent;
  }

  async edit(
    eventId: string,
    user: InternalUser,
    input: EditEventInput,
  ): Promise<EventRowWithOrganizer> {
    const event = await this.getEditableEvent(eventId, user);

    const startDate = input.startDate ?? event.startDate;
    const endDate = input.endDate ?? event.endDate;

    if (endDate <= startDate) {
      throw validationFailed('endDate', END_AFTER_START_MESSAGE);
    }

    if (input.startDate) {
      const latestSalesEnd = await this.ticketTypesRepository.findLatestSalesEnd(eventId);

      if (latestSalesEnd && startDate < latestSalesEnd) {
        throw validationFailed(
          'startDate',
          'Some ticket types are on sale after this time; change their sales end first.',
        );
      }
    }

    if (input.images) {
      const folder = eventImagesFolder(eventId);

      if (!input.images.every((publicId) => this.imagesService.isInFolder(publicId, folder))) {
        throw validationFailed('images', "Every image must belong to this event's folder.");
      }
    }

    return this.eventsRepository.edit(eventId, input);
  }

  async publish(eventId: string, user: InternalUser): Promise<EventRowWithOrganizer> {
    const event = await this.getEditableEvent(eventId, user);

    if (!canTransition(effectiveEventStatus(event), 'published')) {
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

  async cancel(eventId: string, user: InternalUser): Promise<EventRowWithOrganizer> {
    const event = await this.getEditableEvent(eventId, user);

    if (!canTransition(effectiveEventStatus(event), 'cancelled')) {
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

  async getById(
    eventId: string,
    user: InternalUser | null,
    executor?: Executor,
  ): Promise<EventRowWithOrganizer> {
    const event = await this.eventsRepository.findById(eventId, executor);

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
