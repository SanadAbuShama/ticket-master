import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module.js';
import { EventOrdersController } from './events-orders.controller.js';
import { OrdersService } from './orders.service.js';
import { OrdersRepository } from './orders.repository.js';
import { OrdersExpiryJob } from './orders-expiry.job.js';
import { OrdersController } from './orders.controller.js';
import { OrderPolicy } from './order.policy.js';

@Module({
  controllers: [EventOrdersController, OrdersController],
  imports: [EventsModule],
  providers: [OrdersService, OrdersRepository, OrdersExpiryJob, OrderPolicy],
})
export class OrdersModule {}
