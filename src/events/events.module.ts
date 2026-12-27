import { Module } from '@nestjs/common';
import { EventsController } from './events.controller.js';
import { EventPolicy } from './event.policy.js';
import { EventsService } from './events.service.js';
import { EventsRepository } from './events.repository.js';
import {
  TicketTypesController,
  TicketTypesRepository,
  TicketTypesService,
} from './ticket-types/index.js';
import { MeEventsController } from './me-events.controller.js';
import { ImagesModule } from '../images/index.js';
import { EventPresenter } from './event.presenter.js';

@Module({
  controllers: [EventsController, TicketTypesController, MeEventsController],
  imports: [ImagesModule],
  exports: [TicketTypesRepository, EventsService],
  providers: [
    EventPolicy,
    EventsService,
    EventsRepository,
    TicketTypesRepository,
    TicketTypesService,
    EventPresenter,
  ],
})
export class EventsModule {}
