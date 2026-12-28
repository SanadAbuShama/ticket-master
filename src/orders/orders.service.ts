import { Injectable } from '@nestjs/common';
import { assertEventOnSale, EventsService, TicketTypesRepository } from '../events/index.js';
import type { InternalUser } from '../users/index.js';
import type { CreateOrderRequest } from './dto/index.js';
import { OrdersRepository } from './orders.repository.js';
import { AppError, ErrorCode, type ErrorDetail } from '../shared/index.js';
import { assertLineAllowed } from './order.rules.js';
import type { OrderDetails } from './order.types.js';

@Injectable()
export class OrdersService {
  constructor(
    private readonly ordersRepository: OrdersRepository,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly eventsService: EventsService,
  ) {}

  async reserve(
    eventId: string,
    buyer: InternalUser,
    request: CreateOrderRequest,
  ): Promise<OrderDetails> {
    const event = await this.eventsService.getById(eventId, buyer);
    assertEventOnSale(event);

    const ticketTypeIds = request.items.map((item) => item.ticketTypeId);

    return this.ordersRepository.transaction(async (tx) => {
      const locked = await this.ticketTypesRepository.lockForOrder(eventId, ticketTypeIds, tx);
      const ticketTypeById = new Map(locked.map((ticketType) => [ticketType.id, ticketType]));

      const now = new Date();
      const lines = request.items.map((item, index) => {
        const ticketType = ticketTypeById.get(item.ticketTypeId);
        if (!ticketType || ticketType.status === 'hidden') {
          throw new AppError(ErrorCode.NOT_FOUND);
        }
        assertLineAllowed(ticketType, item.quantity, `items.${index}`, now);
        return { ticketType, quantity: item.quantity };
      });

      await this.ordersRepository.expireBuyerHolds(eventId, buyer.email, tx);

      const availability = await this.ticketTypesRepository.countAvailability(ticketTypeIds, tx);
      const shortages: ErrorDetail[] = lines.flatMap(({ ticketType, quantity }, index) => {
        const available = availability.get(ticketType.id)?.available ?? 0;
        if (quantity <= available) return [];
        return [
          {
            field: `items.${index}.quantity`,
            message: available === 0 ? 'Sold out' : `Only ${available} left`,
            context: { available },
          },
        ];
      });

      if (shortages.length > 0) {
        throw new AppError(ErrorCode.SOLD_OUT, undefined, shortages);
      }

      const items = lines.map(({ ticketType, quantity }) => ({
        ticketTypeId: ticketType.id,
        quantity,
        unitPrice: ticketType.price,
      }));
      const totalAmount = items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);

      const created = await this.ordersRepository.create(
        {
          eventId,
          userId: buyer.id,
          buyerEmail: buyer.email,
          buyerName: buyer.name,
          currency: event.currency,
          totalAmount,
          items,
        },
        tx,
      );

      const titleOf = (ticketTypeId: string) => {
        const ticketType = ticketTypeById.get(ticketTypeId);
        if (!ticketType) throw new Error(`Ticket type ${ticketTypeId} was not locked`);
        return ticketType.title;
      };

      return {
        order: created.order,
        event: {
          id: event.id,
          name: event.name,
          startDate: event.startDate,
          timezone: event.timezone,
        },
        items: created.items.map((item) => ({ ...item, title: titleOf(item.ticketTypeId) })),
      };
    });
  }

  async expireOverdueOrders(): Promise<number> {
    return await this.ordersRepository.expireHolds();
  }
}
