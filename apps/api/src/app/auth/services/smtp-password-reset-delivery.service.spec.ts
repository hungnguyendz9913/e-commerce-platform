import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createTransport } from 'nodemailer';
import { passwordResetDeliveryProvider } from './password-reset-delivery.provider';
import {
  DevPasswordResetDeliveryService,
  PasswordResetDeliveryService,
} from './password-reset-delivery.service';
import { SmtpPasswordResetDeliveryService } from './smtp-password-reset-delivery.service';

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

const smtpEnv = {
  SMTP_HOST: 'smtp.example.com',
  SMTP_FROM: 'shopvn@example.com',
  PASSWORD_RESET_URL: 'https://shopvn.example.com/reset-password',
};

describe('SMTP password reset delivery', () => {
  const sendMail = jest.fn();
  const mockCreateTransport = jest.mocked(createTransport);

  beforeEach(() => {
    mockCreateTransport.mockReturnValue({
      sendMail,
    } as unknown as ReturnType<typeof createTransport>);
    sendMail.mockResolvedValue({});
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  it('requires STARTTLS by default and sends a reset link without HTTP query tokens', async () => {
    const service = new SmtpPasswordResetDeliveryService({
      ...smtpEnv,
      SMTP_USER: 'smtp-user',
      SMTP_PASSWORD: 'mail-secret',
    });

    await service.sendPasswordReset('customer@example.com', 'reset token&more');

    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: smtpEnv.SMTP_HOST,
        port: 587,
        secure: false,
        requireTLS: true,
        ignoreTLS: false,
        logger: false,
        debug: false,
        auth: { user: 'smtp-user', pass: 'mail-secret' },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: smtpEnv.SMTP_FROM,
        to: { name: '', address: 'customer@example.com' },
        text: expect.stringContaining(
          'https://shopvn.example.com/reset-password#token=reset+token%26more',
        ),
      }),
    );
  });

  it('supports implicit TLS with the standard port', () => {
    new SmtpPasswordResetDeliveryService({ ...smtpEnv, SMTP_SECURITY: 'tls' });

    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({ port: 465, secure: true, requireTLS: false }),
    );
  });

  it('supports an unauthenticated test relay when explicitly configured', () => {
    new SmtpPasswordResetDeliveryService({
      ...smtpEnv,
      SMTP_SECURITY: 'none',
      SMTP_PORT: '1025',
      PASSWORD_RESET_URL: 'http://localhost:3000/reset-password',
    });

    expect(mockCreateTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        port: 1025,
        secure: false,
        requireTLS: false,
        ignoreTLS: true,
        auth: undefined,
      }),
    );
  });

  it.each<[NodeJS.ProcessEnv, string]>([
    [{ SMTP_HOST: '' }, 'SMTP_HOST'],
    [{ SMTP_FROM: 'invalid' }, 'SMTP_FROM'],
    [{ SMTP_PORT: '65536' }, 'SMTP_PORT'],
    [{ SMTP_PORT: '587.0' }, 'SMTP_PORT'],
    [{ SMTP_SECURITY: 'on' }, 'SMTP_SECURITY'],
    [{ SMTP_USER: 'smtp-user' }, 'must be set together'],
    [{ SMTP_PASSWORD: 'mail-secret' }, 'must be set together'],
    [
      {
        SMTP_SECURITY: 'none',
        SMTP_USER: 'smtp-user',
        SMTP_PASSWORD: 'mail-secret',
      },
      'SMTP credentials require TLS',
    ],
    [
      { PASSWORD_RESET_URL: 'http://shopvn.example.com/reset-password' },
      'PASSWORD_RESET_URL',
    ],
    [
      {
        PASSWORD_RESET_URL:
          'https://shopvn.example.com/reset-password?token=old',
      },
      'PASSWORD_RESET_URL',
    ],
  ])('rejects invalid configuration %#', (overrides, message) => {
    expect(
      () => new SmtpPasswordResetDeliveryService({ ...smtpEnv, ...overrides }),
    ).toThrow(message);
    expect(mockCreateTransport).not.toHaveBeenCalled();
  });

  it('logs a sanitized delivery failure and keeps the public response generic', async () => {
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    sendMail.mockRejectedValueOnce(
      new Error('sensitive SMTP reply: reset-token'),
    );

    const service = new SmtpPasswordResetDeliveryService(smtpEnv);
    await expect(
      service.sendPasswordReset('customer@example.com', 'reset-token'),
    ).resolves.toBeUndefined();

    expect(log.mock.calls).toEqual([['Password reset email delivery failed.']]);
  });
});

describe('password reset delivery provider', () => {
  it.each([
    ['development', DevPasswordResetDeliveryService],
    ['production', SmtpPasswordResetDeliveryService],
  ])(
    'resolves the %s adapter through Nest DI',
    async (environment, adapter) => {
      const env = { ...process.env, ...smtpEnv, NODE_ENV: environment };
      const restore = jest.replaceProperty(process, 'env', env);
      try {
        const module = await Test.createTestingModule({
          providers: [passwordResetDeliveryProvider],
        }).compile();
        try {
          expect(module.get(PasswordResetDeliveryService)).toBeInstanceOf(
            adapter,
          );
        } finally {
          await module.close();
        }
      } finally {
        restore.restore();
      }
    },
  );
});
