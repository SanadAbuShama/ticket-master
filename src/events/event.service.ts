import { Injectable } from '@nestjs/common';
import { EventsRepository } from './event.repository.js';
import type { CreateEventInput, InternalEvent } from './event.types.js';

@Injectable()
export class EventsService {
  constructor(private readonly eventsRepository: EventsRepository) {}

  async create(organizerId: string, input: CreateEventInput): Promise<InternalEvent> {
    const createdEvent = await this.eventsRepository.create(organizerId, input);

    return createdEvent;
  }
}
