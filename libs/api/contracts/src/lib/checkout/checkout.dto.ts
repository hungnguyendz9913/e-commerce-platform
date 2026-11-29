import { Type } from 'class-transformer';
import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { DeliveryInfoDto } from './delivery-info.dto.js';

// Historical client values MOMO and VNPAY select the demo provider.
export enum CheckoutPaymentProvider {
  COD = 'COD',
  MOCK = 'MOCK',
  MOMO = 'MOMO',
  VNPAY = 'VNPAY',
}

export class CheckoutDto {
  @IsObject()
  @ValidateNested()
  @Type(() => DeliveryInfoDto)
  deliveryInfo!: DeliveryInfoDto;

  @IsEnum(CheckoutPaymentProvider)
  paymentProvider!: CheckoutPaymentProvider;

  @IsOptional()
  @IsString()
  voucherCode?: string;
}
