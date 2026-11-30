import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';
import { passwordResetTemplate } from './templates/password-reset.template.js';

export interface SendEmailInput {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly client: Resend | null;
  private readonly from: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('RESEND_API_KEY');
    // Env validation makes the key mandatory in production; without it in
    // development, emails are logged instead of sent.
    this.client = apiKey ? new Resend(apiKey) : null;
    this.from = config.get<string>('EMAIL_FROM')!;
  }

  /** Sends an email and returns the provider message id. */
  async send(input: SendEmailInput): Promise<string> {
    if (!this.client) {
      this.logger.warn(
        `RESEND_API_KEY not set, email not sent. To: ${String(input.to)} | Subject: ${input.subject}\n${input.text ?? input.html}`,
      );
      return 'dev-not-sent';
    }

    const { data, error } = await this.client.emails.send({
      from: this.from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      text: input.text,
    });

    if (error || !data) {
      this.logger.error(`Resend error: ${error?.name} - ${error?.message}`);
      throw new ServiceUnavailableException(
        'No fue posible enviar el correo. Intenta de nuevo más tarde.',
      );
    }
    return data.id;
  }

  sendPasswordResetEmail(
    to: string,
    params: { name: string; resetUrl: string; expiresInMinutes: number },
  ): Promise<string> {
    const { subject, html, text } = passwordResetTemplate(params);
    return this.send({ to, subject, html, text });
  }
}
