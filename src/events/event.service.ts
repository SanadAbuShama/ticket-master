import { Injectable } from '@nestjs/common';
import { EventsRepository } from './event.repository.js';
import type { CreateEventInput, EditEventInput, InternalEvent } from './event.types.js';
import { AuthorizationService } from '@nestjs/authorization';
import { EventPolicy } from './event.policy.js';
import type { InternalUser } from '../users/user.types.js';
import { AppError } from '../common/errors/app.error.js';
import { ErrorCode } from '../common/errors/error.codes.js';
import { effectiveStatus } from './event.status.js';

@Injectable()
export class EventsService {
  constructor(
    private readonly eventsRepository: EventsRepository,
    private readonly authorization: AuthorizationService,
  ) {}

  async create(organizerId: string, input: CreateEventInput): Promise<InternalEvent> {
    const createdEvent = await this.eventsRepository.create(organizerId, input);

    return createdEvent;
  }

  async edit(eventId: string, user: InternalUser, input: EditEventInput): Promise<InternalEvent> {
    const event = await this.eventsRepository.findById(eventId);

    const canView = !!event && (await this.authorization.can(EventPolicy, 'view', user, event));

    if (!event || !canView) {
      throw new AppError(ErrorCode.NOT_FOUND);
    }

    const canEdit = await this.authorization.can(EventPolicy, 'edit', user, event);

    if (!canEdit) {
      throw new AppError(ErrorCode.FORBIDDEN);
    }

    const status = effectiveStatus(event);

    if (status === 'cancelled' || status === 'ended') {
      throw new AppError(ErrorCode.EVENT_NOT_EDITABLE);
    }

    const startDate = input.startDate ?? event.startDate;
    const endDate = input.endDate ?? event.endDate;

    if (endDate <= startDate) {
      throw new AppError(ErrorCode.VALIDATION_FAILED, undefined, [
        { field: 'endDate', message: 'Must be after the start date.' },
      ]);
    }

    return await this.eventsRepository.edit(eventId, input);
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
