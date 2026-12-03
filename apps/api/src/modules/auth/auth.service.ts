import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, RoleName } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../common/prisma/prisma.service';
import { randomToken, sha256 } from '../../common/utils/api-key.util';
import { EmailService } from './email.service';
import { TokensService } from './tokens.service';
import { ChangePasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './dto/auth.dto';

const MAX_FAILED_LOGINS = 8;
const LOCK_MINUTES = 15;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tokens: TokensService,
    private readonly email: EmailService,
    private readonly config: ConfigService,
  ) {}

  private get webBase() {
    return this.config.get<string>('web.baseUrl');
  }

  private get rounds() {
    return this.config.get<number>('security.bcryptRounds') ?? 10;
  }

  async register(dto: RegisterDto, meta: { ip?: string; userAgent?: string } = {}) {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) throw new ConflictException('An account with this email already exists');

    const passwordHash = await bcrypt.hash(dto.password, this.rounds);
    const userRole = await this.prisma.role.upsert({
      where: { name: RoleName.USER },
      create: { name: RoleName.USER, description: 'Standard platform user' },
      update: {},
    });

    const user = await this.prisma.user.create({
      data: {
        email,
        passwordHash,
        displayName: dto.displayName ?? email.split('@')[0],
        isDeveloper: Boolean(dto.isDeveloper),
        status: 'PENDING_VERIFICATION',
        profile: { create: {} },
        roles: { create: { roleId: userRole.id } },
      },
    });

    if (dto.isDeveloper) {
      const devRole = await this.prisma.role.upsert({
        where: { name: RoleName.DEVELOPER },
        create: { name: RoleName.DEVELOPER, description: 'API developer' },
        update: {},
      });
      await this.prisma.userRole.upsert({
        where: { userId_roleId: { userId: user.id, roleId: devRole.id } },
        create: { userId: user.id, roleId: devRole.id },
        update: {},
      });
    }

    const verification = await this.createVerificationToken(user.id);
    const delivery = await this.email.sendVerification(
      email,
      `${this.webBase}/verify-email?token=${verification}`,
    );

    await this.audit(user.id, 'auth.register', user.id, { ip: meta.ip });
    const session = await this.tokens.issueRefreshToken(user.id, meta);
    const accessToken = await this.issueAccess(user.id);
    // Re-read with roles so the response reflects assigned roles.
    const withRoles = await this.prisma.user.findUniqueOrThrow({
      where: { id: user.id },
      include: { roles: { include: { role: true } } },
    });
    return {
      user: this.publicUser(withRoles),
      accessToken,
      refreshToken: session.token,
      emailVerification: { required: true, delivered: delivery.delivered, driver: delivery.driver },
    };
  }

  async login(dto: LoginDto, meta: { ip?: string; userAgent?: string } = {}) {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { roles: { include: { role: true } } },
    });
    if (!user || !user.passwordHash) throw new UnauthorizedException('Invalid email or password');
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account temporarily locked after repeated failed logins');
    }
    if (user.status === 'SUSPENDED') throw new UnauthorizedException('Account suspended');

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      const failed = user.failedLogins + 1;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLogins: failed,
          lockedUntil:
            failed >= MAX_FAILED_LOGINS ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
        },
      });
      throw new UnauthorizedException('Invalid email or password');
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() },
    });

    const session = await this.tokens.issueRefreshToken(user.id, meta);
    const accessToken = await this.issueAccess(user.id);
    await this.audit(user.id, 'auth.login', user.id, { ip: meta.ip });
    return { user: this.publicUser(user), accessToken, refreshToken: session.token };
  }

  async refresh(rawToken: string | undefined, meta: { ip?: string; userAgent?: string } = {}) {
    if (!rawToken) throw new UnauthorizedException('Missing refresh token');
    const rotated = await this.tokens.rotateRefreshToken(rawToken, meta);
    if (!rotated) throw new UnauthorizedException('Refresh token is invalid or expired');
    const accessToken = await this.issueAccess(rotated.userId);
    const user = await this.prisma.user.findUnique({
      where: { id: rotated.userId },
      include: { roles: { include: { role: true } } },
    });
    return { accessToken, refreshToken: rotated.token, user: user ? this.publicUser(user) : null };
  }

  async logout(rawToken: string | undefined) {
    if (rawToken) await this.tokens.revokeSession(rawToken);
    return { ok: true };
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    // Always return success to avoid account enumeration.
    if (!user) return { ok: true };
    const token = randomToken(32);
    await this.prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });
    await this.email.sendPasswordReset(user.email, `${this.webBase}/reset-password?token=${token}`);
    await this.audit(user.id, 'auth.password_reset_requested', user.id);
    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const tokenHash = sha256(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Reset token is invalid or expired');
    }
    const passwordHash = await bcrypt.hash(dto.password, this.rounds);
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: record.userId }, data: { passwordHash } }),
      this.prisma.passwordResetToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    await this.audit(record.userId, 'auth.password_reset', record.userId);
    return { ok: true };
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user?.passwordHash) throw new NotFoundException('User not found');
    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Current password is incorrect');
    const passwordHash = await bcrypt.hash(dto.newPassword, this.rounds);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    await this.tokens.revokeAllSessions(userId);
    await this.audit(userId, 'auth.password_changed', userId);
    return { ok: true, sessionsRevoked: true };
  }

  async verifyEmail(token: string) {
    const tokenHash = sha256(token);
    const record = await this.prisma.emailVerificationToken.findUnique({ where: { tokenHash } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException('Verification token is invalid or expired');
    }
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { emailVerified: true, status: 'ACTIVE' },
      }),
      this.prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
    ]);
    return { ok: true };
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');
    if (user.emailVerified) throw new BadRequestException('Email already verified');
    const token = await this.createVerificationToken(userId);
    const delivery = await this.email.sendVerification(
      user.email,
      `${this.webBase}/verify-email?token=${token}`,
    );
    return { ok: true, delivered: delivery.delivered };
  }

  /** Google OAuth callback handler: links or creates an account. */
  async loginWithGoogle(profile: {
    provider: 'google';
    providerUserId: string;
    email?: string;
    displayName?: string;
    avatarUrl?: string;
  }) {
    if (!profile.email) throw new BadRequestException('Google account has no verified email');
    const email = profile.email.toLowerCase();
    const userRole = await this.prisma.role.upsert({
      where: { name: RoleName.USER },
      create: { name: RoleName.USER, description: 'Standard platform user' },
      update: {},
    });

    const user = await this.prisma.user.upsert({
      where: { email },
      create: {
        email,
        emailVerified: true,
        status: 'ACTIVE',
        displayName: profile.displayName,
        avatarUrl: profile.avatarUrl,
        profile: { create: {} },
        roles: { create: { roleId: userRole.id } },
        oauthAccounts: {
          create: { provider: profile.provider, providerUserId: profile.providerUserId, email },
        },
      },
      update: {
        emailVerified: true,
        lastLoginAt: new Date(),
      },
      include: { roles: { include: { role: true } } },
    });

    await this.prisma.oAuthAccount.upsert({
      where: { provider_providerUserId: { provider: profile.provider, providerUserId: profile.providerUserId } },
      create: { userId: user.id, provider: profile.provider, providerUserId: profile.providerUserId, email },
      update: {},
    });

    const session = await this.tokens.issueRefreshToken(user.id, { userAgent: 'google-oauth' });
    const accessToken = await this.issueAccess(user.id);
    return { user: this.publicUser(user), accessToken, refreshToken: session.token };
  }

  googleEnabled(): boolean {
    return this.config.get<boolean>('google.enabled') ?? false;
  }

  private async createVerificationToken(userId: string) {
    const token = randomToken(32);
    await this.prisma.emailVerificationToken.create({
      data: { userId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + 24 * 3600 * 1000) },
    });
    return token;
  }

  private async issueAccess(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { roles: { include: { role: true } } },
    });
    if (!user) throw new UnauthorizedException('User no longer exists');
    return this.tokens.issueAccessToken({
      sub: user.id,
      email: user.email,
      roles: user.roles.map((r) => r.role.name),
      isDeveloper: user.isDeveloper,
    });
  }

  private publicUser(user: {
    id: string;
    email: string;
    displayName: string | null;
    avatarUrl: string | null;
    emailVerified: boolean;
    status: string;
    isDeveloper: boolean;
    roles?: Array<{ role: { name: string } }>;
  }) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      emailVerified: user.emailVerified,
      status: user.status,
      isDeveloper: user.isDeveloper,
      roles: user.roles?.map((r) => r.role.name) ?? [],
    };
  }

  private async audit(actorId: string | null, action: string, target?: string, metadata?: Record<string, unknown>) {
    try {
      await this.prisma.auditLog.create({ data: { actorId, action, target, metadata: (metadata ?? {}) as Prisma.InputJsonValue } });
    } catch (err) {
      this.logger.warn(`Audit log failed: ${(err as Error).message}`);
    }
  }
}
