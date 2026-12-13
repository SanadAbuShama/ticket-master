import { Injectable } from '@nestjs/common';
import { TicketTypesRepository } from './ticket-type.repository.js';
import type {
  CreateTicketTypeInput,
  EditTicketTypeInput,
  TicketTypeRow,
} from './ticket-type.types.js';
import { AuthorizationService } from '@nestjs/authorization';
import { EventPolicy } from '../event.policy.js';
import type { InternalUser } from '../../users/user.types.js';
import { AppError } from '../../common/errors/app.error.js';
import { ErrorCode } from '../../common/errors/error.codes.js';
import { EventsService } from '../event.service.js';
import { assertTicketTypeIsValid } from './ticket-types.rules.js';

@Injectable()
export class TicketTypesService {
  constructor(
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly eventsService: EventsService,
    private readonly authorization: AuthorizationService,
  ) {}

  async create(
    eventId: string,
    user: InternalUser,
    input: CreateTicketTypeInput,
  ): Promise<TicketTypeRow> {
    const event = await this.eventsService.getEditableEvent(eventId, user);

    assertTicketTypeIsValid(input, event);

    const createdTicketType = await this.ticketTypesRepository.create(eventId, input);

    return createdTicketType;
  }

  async edit(
    eventId: string,
    ticketTypeId: string,
    user: InternalUser,
    input: EditTicketTypeInput,
  ): Promise<TicketTypeRow> {
    const [ticketType, event] = await Promise.all([
      this.ticketTypesRepository.findById(eventId, ticketTypeId),
      this.eventsService.getEditableEvent(eventId, user),
    ]);

    if (!ticketType) throw new AppError(ErrorCode.NOT_FOUND);

    const merged = {
      salesStart: input.salesStart ?? ticketType.salesStart,
      salesEnd: input.salesEnd ?? ticketType.salesEnd,
      capacity: input.capacity ?? ticketType.capacity,
      perOrderLimit: input.perOrderLimit ?? ticketType.perOrderLimit,
    };

    assertTicketTypeIsValid(merged, event);

    return await this.ticketTypesRepository.edit(event.id, ticketTypeId, input);
  }

  async getById(eventId: string, ticketTypeId: string, user: InternalUser | null) {
    const [event, ticketType] = await Promise.all([
      this.eventsService.getById(eventId, user),
      this.ticketTypesRepository.findById(eventId, ticketTypeId),
    ]);

    if (!ticketType) throw new AppError(ErrorCode.NOT_FOUND);

    // Organizers and admins (who can edit the event) can see hidden ticket types.
    if (ticketType.status === 'hidden') {
      const canSeeHidden = await this.authorization.can(EventPolicy, 'edit', user, event);
      if (!canSeeHidden) throw new AppError(ErrorCode.NOT_FOUND);
    }

    return ticketType;
  }
}
