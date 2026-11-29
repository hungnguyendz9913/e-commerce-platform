import type { FactoryProvider } from '@nestjs/common';
import {
  DevPasswordResetDeliveryService,
  PasswordResetDeliveryService,
} from './password-reset-delivery.service';
import { SmtpPasswordResetDeliveryService } from './smtp-password-reset-delivery.service';

export const passwordResetDeliveryProvider: FactoryProvider<PasswordResetDeliveryService> =
  {
    provide: PasswordResetDeliveryService,
    useFactory: () => {
      const env = process.env;
      return env.NODE_ENV === 'production'
        ? new SmtpPasswordResetDeliveryService(env)
        : new DevPasswordResetDeliveryService();
    },
  };
