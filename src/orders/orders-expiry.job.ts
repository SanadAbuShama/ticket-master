import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { OrdersService } from './orders.service.js';

const EVERY_MINUTE_MS = 60_000;

@Injectable()
export class OrdersExpiryJob {
  private readonly logger = new Logger(OrdersExpiryJob.name);

  constructor(private readonly ordersService: OrdersService) {}

  @Interval(EVERY_MINUTE_MS)
  async run(): Promise<void> {
    this.logger.log('Expiry job ran');
    try {
      const expired = await this.ordersService.expireOverdueOrders();
      if (expired > 0) {
        this.logger.log(`Marked ${expired} overdue order(s) as expired`);
      }
    } catch (error) {
      this.logger.error(
        'Expiring overdue orders failed',
        error instanceof Error ? error.stack : error,
      );
    }
  }
}
