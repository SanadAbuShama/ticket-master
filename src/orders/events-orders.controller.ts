import { Can } from '@nestjs/authorization';
import { CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Param, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiTags } from '@nestjs/swagger';
import { ApiErrorResponse, ApiSessionRequired, ErrorCode } from '../shared/index.js';
import {
  createOrderRequestSchema,
  eventOrderParamsSchema,
  orderResponseSchema,
  type CreateOrderRequest,
  type EventOrderParams,
  type OrderResponse,
} from './dto/index.js';
import { OrdersService } from './orders.service.js';
import { toOrderResponse } from './order.mapper.js';
import type { InternalUser } from '../users/index.js';
import { OrderPolicy } from './order.policy.js';

@ApiTags('Orders')
@Controller('events/:eventId/orders')
export class EventOrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Can(OrderPolicy, 'create')
  @ApiCreatedResponse({
    description: 'The created order',
    standardSchema: orderResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.PER_ORDER_LIMIT_EXCEEDED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_PUBLISHED)
  @ApiErrorResponse(ErrorCode.EVENT_ALREADY_STARTED)
  @ApiErrorResponse(ErrorCode.SALES_NOT_OPEN)
  @ApiErrorResponse(ErrorCode.SALES_CLOSED)
  @ApiErrorResponse(ErrorCode.SOLD_OUT)
  @ApiErrorResponse(ErrorCode.PENDING_ORDER_EXISTS)
  @ApiSessionRequired()
  @Post()
  async reserve(
    @CurrentUser() user: InternalUser,
    @Body({ schema: createOrderRequestSchema }) body: CreateOrderRequest,
    @Param({ schema: eventOrderParamsSchema }) { eventId }: EventOrderParams,
  ): Promise<OrderResponse> {
    const orderDetails = await this.ordersService.reserve(eventId, user, body);

    return toOrderResponse(orderDetails);
  }
}
