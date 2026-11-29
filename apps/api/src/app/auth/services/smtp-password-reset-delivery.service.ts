import { Logger } from '@nestjs/common';
import { isEmail } from 'class-validator';
import { createTransport } from 'nodemailer';
import { PasswordResetDeliveryService } from './password-reset-delivery.service';

function readSmtpConfig(env: NodeJS.ProcessEnv) {
  const host = env.SMTP_HOST?.trim();
  if (!host || !/^[a-z0-9.:-]+$/i.test(host)) {
    throw new Error('SMTP_HOST must be an SMTP hostname or IP address.');
  }

  const security = env.SMTP_SECURITY || 'starttls';
  if (security !== 'starttls' && security !== 'tls' && security !== 'none') {
    throw new Error('SMTP_SECURITY must be starttls, tls, or none.');
  }

  const portText = env.SMTP_PORT || (security === 'tls' ? '465' : '587');
  const port = Number(portText);
  if (!/^\d+$/.test(portText) || port < 1 || port > 65535) {
    throw new Error('SMTP_PORT must be an integer from 1 to 65535.');
  }

  const from = env.SMTP_FROM?.trim();
  if (!from || !isEmail(from)) {
    throw new Error('SMTP_FROM must be a valid sender email address.');
  }

  const user = env.SMTP_USER?.trim();
  const pass = env.SMTP_PASSWORD;
  if (Boolean(user) !== Boolean(pass)) {
    throw new Error('SMTP_USER and SMTP_PASSWORD must be set together.');
  }
  if (security === 'none' && user) {
    throw new Error('SMTP credentials require TLS.');
  }

  const resetUrl = URL.parse(env.PASSWORD_RESET_URL ?? '');
  const loopback = ['localhost', '127.0.0.1', '[::1]'];
  if (
    !resetUrl ||
    (resetUrl.protocol !== 'https:' &&
      !(
        resetUrl.protocol === 'http:' && loopback.includes(resetUrl.hostname)
      )) ||
    resetUrl.username ||
    resetUrl.password ||
    resetUrl.hash ||
    resetUrl.searchParams.has('token')
  ) {
    throw new Error(
      'PASSWORD_RESET_URL must be an HTTPS link or a loopback HTTP link without credentials or a token.',
    );
  }

  return {
    from,
    resetUrl,
    transport: {
      host,
      port,
      secure: security === 'tls',
      requireTLS: security === 'starttls',
      ignoreTLS: security === 'none',
      auth: user && pass ? { user, pass } : undefined,
      connectionTimeout: 5_000,
      greetingTimeout: 5_000,
      socketTimeout: 10_000,
      logger: false,
      debug: false,
    },
  };
}

export class SmtpPasswordResetDeliveryService extends PasswordResetDeliveryService {
  private readonly logger = new Logger(SmtpPasswordResetDeliveryService.name);
  private readonly config: ReturnType<typeof readSmtpConfig>;
  private readonly transport: ReturnType<typeof createTransport>;

  constructor(env: NodeJS.ProcessEnv) {
    super();
    this.config = readSmtpConfig(env);
    this.transport = createTransport(this.config.transport);
  }

  async sendPasswordReset(email: string, token: string): Promise<void> {
    const url = new URL(this.config.resetUrl);
    // The browser reads the fragment locally; HTTP requests omit it.
    url.hash = new URLSearchParams({ token }).toString();

    try {
      await this.transport.sendMail({
        from: this.config.from,
        to: { name: '', address: email },
        subject: 'Đặt lại mật khẩu ShopVN',
        text: [
          'Mở liên kết sau để đặt lại mật khẩu ShopVN:',
          '',
          url.toString(),
          '',
          'Liên kết hết hạn sau 1 giờ. Nếu bạn không yêu cầu, hãy bỏ qua email này.',
        ].join('\n'),
      });
    } catch {
      // SMTP errors may contain credentials, addresses, or message contents.
      this.logger.error('Password reset email delivery failed.');
    }
  }
}
