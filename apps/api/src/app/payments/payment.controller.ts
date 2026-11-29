import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
  type RawBodyRequest,
} from '@nestjs/common';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import {
  type AuthenticatedUser,
  CurrentUser,
  Roles,
  RolesGuard,
} from '@e-commerce-platform/api-common';
import { Roles as RoleValues } from '@e-commerce-platform/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MockPaymentProvider } from './mock-payment.provider';
import { PAYMENT_OUTCOMES, type PaymentOutcome } from './payment-provider';
import { PaymentService } from './payment.service';

class CreatePaymentDto {
  @IsUUID()
  orderId!: string;

  @IsOptional()
  @IsUUID()
  retryOf?: string;
}

class SimulatePaymentDto {
  @IsIn(PAYMENT_OUTCOMES)
  outcome!: PaymentOutcome;
}

@Controller('payments')
export class PaymentController {
  constructor(
    private readonly payments: PaymentService,
    private readonly mock: MockPaymentProvider,
  ) {}

  @Get('methods')
  methods() {
    return { mockEnabled: this.mock.enabled };
  }

  @Post('create')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleValues.CUSTOMER)
  create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.payments.create(user.userId, dto.orderId, dto.retryOf);
  }

  @Get(':id/status')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleValues.CUSTOMER)
  status(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.payments.getStatus(user.userId, id);
  }

  @Post('mock/:id/outcome')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(RoleValues.CUSTOMER)
  simulate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SimulatePaymentDto,
  ) {
    return this.payments.simulate(user.userId, id, dto.outcome);
  }

  @Post('webhook/:provider')
  @HttpCode(200)
  webhook(
    @Param('provider') provider: string,
    @Req() request: RawBodyRequest<{ headers: object }>,
    @Headers('x-payment-signature') signature = '',
    @Headers('x-payment-timestamp') timestamp = '',
  ) {
    if (provider !== 'mock')
      throw new NotFoundException('Payment provider not found');
    return this.payments.webhook(
      request.rawBody ?? Buffer.alloc(0),
      signature,
      timestamp,
    );
  }
}
