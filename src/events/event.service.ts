import { Injectable } from '@nestjs/common';
import { EventsRepository } from './event.repository.js';
import type { CreateEventInput, InternalEvent } from './event.types.js';
import { AuthorizationService } from '@nestjs/authorization';
import { EventPolicy } from './event.policy.js';
import type { InternalUser } from '../users/user.types.js';
import { AppError } from '../common/errors/app.error.js';
import { ErrorCode } from '../common/errors/error.codes.js';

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
