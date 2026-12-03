import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module.js';
import { EventsController } from './event.controller.js';
import { EventPolicy } from './event.policy.js';
import { EventsService } from './event.service.js';
import { EventsRepository } from './event.repository.js';

@Module({
  imports: [UsersModule],
  controllers: [EventsController],
  providers: [EventPolicy, EventsService, EventsRepository],
})
export class EventsModule {}
