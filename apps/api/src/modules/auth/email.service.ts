import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Transactional email abstraction.
 *
 * Drivers: `console` (development: logs the message and verification link) and
 * `smtp` (production: requires SMTP_URL). No credentials are invented; when SMTP
 * is not configured the app stays fully functional and the link is logged.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private transporter: unknown = null;

  constructor(private readonly config: ConfigService) {
    const driver = config.get<string>('mail.driver');
    const smtpUrl = config.get<string>('mail.smtpUrl');
    if (driver === 'smtp' && smtpUrl) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const nodemailer = require('nodemailer');
        this.transporter = nodemailer.createTransport(smtpUrl);
        this.logger.log('SMTP email driver configured');
      } catch (err) {
        this.logger.error(`SMTP driver unavailable: ${(err as Error).message}`);
      }
    } else {
      this.logger.log('Email driver: console (verification links are logged, not sent)');
    }
  }

  async send(to: string, subject: string, html: string, text?: string): Promise<{ delivered: boolean; driver: string }> {
    const from = this.config.get<string>('mail.from');
    if (this.transporter) {
      try {
        await (this.transporter as { sendMail: (o: unknown) => Promise<unknown> }).sendMail({
          from,
          to,
          subject,
          html,
          text: text ?? html.replace(/<[^>]+>/g, ' '),
        });
        return { delivered: true, driver: 'smtp' };
      } catch (err) {
        this.logger.error(`Email delivery failed: ${(err as Error).message}`);
        return { delivered: false, driver: 'smtp' };
      }
    }
    this.logger.log(`[email:console] to=${to} subject="${subject}"\n${text ?? html}`);
    return { delivered: false, driver: 'console' };
  }

  async sendVerification(to: string, link: string) {
    return this.send(
      to,
      'Verify your CryptoPulse account',
      `<p>Welcome to CryptoPulse. Confirm your email address:</p><p><a href="${link}">${link}</a></p><p>This link expires in 24 hours.</p>`,
    );
  }

  async sendPasswordReset(to: string, link: string) {
    return this.send(
      to,
      'Reset your CryptoPulse password',
      `<p>Use the link below to reset your password:</p><p><a href="${link}">${link}</a></p><p>If you did not request this, ignore this email. The link expires in 1 hour.</p>`,
    );
  }
}
