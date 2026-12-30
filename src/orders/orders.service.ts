import { Injectable } from '@nestjs/common';
import {
  type TicketInput,
  assertEventOnSale,
  EventsService,
  TicketTypesRepository,
  generateTicketCode,
} from '../events/index.js';
import type { InternalUser } from '../users/index.js';
import type { CreateOrderRequest } from './dto/index.js';
import { OrdersRepository } from './orders.repository.js';
import { AppError, ErrorCode, type ErrorDetail } from '../shared/index.js';
import { assertLineAllowed } from './order.rules.js';
import type { OrderDetails } from './order.types.js';
import { effectiveOrderStatus } from './order.status.js';
import { OrderPolicy } from './order.policy.js';
import { AuthorizationService } from '@nestjs/authorization';

@Injectable()
export class OrdersService {
  constructor(
    private readonly ordersRepository: OrdersRepository,
    private readonly ticketTypesRepository: TicketTypesRepository,
    private readonly eventsService: EventsService,
    private readonly authorization: AuthorizationService,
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

      const createdOrderItems = await this.ordersRepository.findOrderItems(created.order.id, tx);

      return {
        order: created.order,
        event: event,
        items: createdOrderItems,
        tickets: [],
      };
    });
  }

  async expireOverdueOrders(): Promise<number> {
    return await this.ordersRepository.expireHolds();
  }

  async confirm(orderId: string, buyer: InternalUser): Promise<OrderDetails> {
    return this.ordersRepository.transaction(async (tx) => {
      const lockedOrder = await this.ordersRepository.lockForBuyer(orderId, tx);

      const canManage =
        !!lockedOrder && (await this.authorization.can(OrderPolicy, 'manage', buyer, lockedOrder));

      if (!lockedOrder || !canManage) {
        throw new AppError(ErrorCode.NOT_FOUND);
      }

      const event = await this.eventsService.getById(lockedOrder.eventId, buyer, tx);

      if (lockedOrder.status === 'paid') {
        const orderItems = await this.ordersRepository.findOrderItems(orderId, tx);
        const tickets = await this.ordersRepository.findTickets(orderId, tx);

        return {
          order: lockedOrder,
          event: event,
          items: orderItems,
          tickets,
        };
      }

      if (lockedOrder.status !== 'pending_payment') {
        throw new AppError(ErrorCode.ORDER_NOT_PENDING);
      }

      if (effectiveOrderStatus(lockedOrder) === 'expired') {
        throw new AppError(ErrorCode.ORDER_EXPIRED);
      }

      if (lockedOrder.totalAmount > 0) {
        throw new AppError(ErrorCode.PAYMENT_REQUIRED);
      }

      assertEventOnSale(event);

      const paidOrder = await this.ordersRepository.markPaid(orderId, tx);

      const orderItems = await this.ordersRepository.findOrderItems(orderId, tx);

      const ticketsToCreate: TicketInput[] = orderItems.flatMap((item) =>
        Array.from({ length: item.quantity }, () => ({
          orderId,
          ticketTypeId: item.ticketTypeId,
          code: generateTicketCode(),
          status: 'valid' as const,
        })),
      );

      await this.ordersRepository.createTickets(ticketsToCreate, tx);

      const tickets = await this.ordersRepository.findTickets(orderId, tx);

      return {
        order: paidOrder,
        event,
        items: orderItems,
        tickets: tickets,
      };
    });
  }
}
