import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, VerifyCallback } from 'passport-google-oauth20';

/**
 * Google OAuth strategy. Inactive unless GOOGLE_CLIENT_ID/SECRET are configured;
 * the controller returns 503 while it is disabled instead of faking a login.
 */
@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  private readonly logger = new Logger(GoogleStrategy.name);
  readonly enabled: boolean;

  constructor(config: ConfigService) {
    super({
      clientID: config.get<string>('google.clientId') ?? 'disabled-client-id',
      clientSecret: config.get<string>('google.clientSecret') ?? 'disabled-client-secret',
      callbackURL: config.get<string>('google.callbackUrl')!,
      scope: ['email', 'profile'],
    });
    this.enabled = config.get<boolean>('google.enabled') ?? false;
    if (!this.enabled) this.logger.log('Google OAuth disabled (no credentials configured)');
  }

  async validate(_accessToken: string, _refreshToken: string, profile: Profile, done: VerifyCallback) {
    if (!this.enabled) return done(new Error('Google OAuth is not configured'), undefined);
    const email = profile.emails?.[0]?.value;
    done(null, {
      provider: 'google',
      providerUserId: profile.id,
      email,
      displayName: profile.displayName,
      avatarUrl: profile.photos?.[0]?.value,
    });
  }
}
