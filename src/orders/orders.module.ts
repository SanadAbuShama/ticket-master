import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { EventOrdersController } from './events-orders.controller.js';
import { OrdersService } from './orders.service.js';
import { OrdersRepository } from './orders.repository.js';

@Module({
  controllers: [EventOrdersController],
  imports: [EventsModule],
  providers: [OrdersService, OrdersRepository],
})
export class OrdersModule {}
