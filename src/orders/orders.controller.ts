import { Can } from '@nestjs/authorization';
import { CurrentUser } from '@nestjs/authentication';
import { Controller, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponse,
  ApiSessionRequired,
  ErrorCode,
  idParamSchema,
  type IDParam,
} from '../shared/index.js';
import { orderResponseSchema, type OrderResponse } from './dto/index.js';
import { OrdersService } from './orders.service.js';
import { toOrderResponse } from './order.mapper.js';
import type { InternalUser } from '../users/index.js';

@ApiTags('Orders')
@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Can.Anyone()
  @ApiOkResponse({
    description: 'The confirmed order',
    standardSchema: orderResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.ORDER_NOT_PENDING)
  @ApiErrorResponse(ErrorCode.ORDER_EXPIRED)
  @ApiErrorResponse(ErrorCode.PAYMENT_REQUIRED)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_PUBLISHED)
  @ApiErrorResponse(ErrorCode.EVENT_ALREADY_STARTED)
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiSessionRequired()
  @HttpCode(200)
  @Post(':id/confirm')
  async confirm(
    @CurrentUser() user: InternalUser,
    @Param({ schema: idParamSchema }) { id }: IDParam,
  ): Promise<OrderResponse> {
    const orderDetails = await this.ordersService.confirm(id, user);

    return toOrderResponse(orderDetails);
  }
}
