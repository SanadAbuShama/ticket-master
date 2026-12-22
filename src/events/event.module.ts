import { Module } from '@nestjs/common';
import { EventsController } from './event.controller.js';
import { EventPolicy } from './event.policy.js';
import { EventsService } from './event.service.js';
import { EventsRepository } from './event.repository.js';
import { TicketTypesController } from './ticket-types/ticket-type.controller.js';
import { TicketTypesRepository } from './ticket-types/ticket-type.repository.js';
import { TicketTypesService } from './ticket-types/ticket-type.service.js';
import { MeEventsController } from './me-event.controller.js';
import { ImagesModule } from '../images/images.module.js';
import { EventPresenter } from './event.presenter.js';

@Module({
  controllers: [EventsController, TicketTypesController, MeEventsController],
  imports: [ImagesModule],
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
