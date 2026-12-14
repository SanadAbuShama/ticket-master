import { Can } from '@nestjs/authorization';
import { Authenticate, CurrentUser } from '@nestjs/authentication';
import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import {
  ApiErrorResponse,
  ApiSessionRequired,
} from '../../common/decorators/api.doc.decorators.js';
import { ErrorCode } from '../../common/errors/error.codes.js';
import type { InternalUser } from '../../users/user.types.js';
import { toTicketTypeResponse } from './ticket-type.mapper.js';
import {
  type CreateTicketTypeRequest,
  createTicketTypeRequestSchema,
  type EditTicketTypeRequest,
  editTicketTypeRequestSchema,
  type EventTicketTypeParams,
  eventTicketTypeParamsSchema,
  type TicketTypeParams,
  ticketTypeParamsSchema,
} from './ticket-type.request.js';
import { type TicketTypeResponse, ticketTypeResponseSchema } from './ticket-type.response.js';
import { TicketTypesService } from './ticket-type.service.js';

@ApiTags('Ticket Types')
@Controller('events/:eventId/ticket-types')
export class TicketTypesController {
  constructor(private readonly ticketTypesService: TicketTypesService) {}

  @Can.Anyone()
  @ApiCreatedResponse({
    description: 'The new ticket type',
    standardSchema: ticketTypeResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_EDITABLE)
  @ApiSessionRequired()
  @Post()
  async createTicketType(
    @CurrentUser() user: InternalUser,
    @Param({ schema: eventTicketTypeParamsSchema }) { eventId }: EventTicketTypeParams,
    @Body({ schema: createTicketTypeRequestSchema }) body: CreateTicketTypeRequest,
  ): Promise<TicketTypeResponse> {
    const ticketType = await this.ticketTypesService.create(eventId, user, body);

    return toTicketTypeResponse(ticketType);
  }

  @Can.Anyone()
  @ApiOkResponse({
    description: 'The updated ticket type',
    standardSchema: ticketTypeResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.FORBIDDEN)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @ApiErrorResponse(ErrorCode.EVENT_NOT_EDITABLE)
  @ApiSessionRequired()
  @Patch(':ticketTypeId')
  async editTicketType(
    @CurrentUser() user: InternalUser,
    @Param({ schema: ticketTypeParamsSchema }) { eventId, ticketTypeId }: TicketTypeParams,
    @Body({ schema: editTicketTypeRequestSchema }) body: EditTicketTypeRequest,
  ): Promise<TicketTypeResponse> {
    const ticketType = await this.ticketTypesService.edit(eventId, ticketTypeId, user, body);

    return toTicketTypeResponse(ticketType);
  }

  @Authenticate({ optional: true })
  @Can.Anyone()
  @ApiOkResponse({
    description: 'The requested ticket type',
    standardSchema: ticketTypeResponseSchema,
  })
  @ApiErrorResponse(ErrorCode.VALIDATION_FAILED)
  @ApiErrorResponse(ErrorCode.NOT_FOUND)
  @Get(':ticketTypeId')
  async getTicketType(
    @CurrentUser() user: InternalUser | null,
    @Param({ schema: ticketTypeParamsSchema }) { eventId, ticketTypeId }: TicketTypeParams,
  ): Promise<TicketTypeResponse> {
    const ticketType = await this.ticketTypesService.getById(eventId, ticketTypeId, user);

    return toTicketTypeResponse(ticketType);
  }
}
