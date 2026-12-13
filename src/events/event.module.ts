import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { EventsController } from './event.controller.js';
import { EventPolicy } from './event.policy.js';
import { EventsService } from './event.service.js';
import { EventsRepository } from './event.repository.js';
import { TicketTypesController } from './ticket-types/ticket-type.controller.js';
import { TicketTypesRepository } from './ticket-types/ticket-type.repository.js';
import { TicketTypesService } from './ticket-types/ticket-type.service.js';

@Module({
  controllers: [EventsController, TicketTypesController],
  providers: [
    EventPolicy,
    EventsService,
    EventsRepository,
    TicketTypesRepository,
    TicketTypesService,
  ],
})
export class EventsModule {}
