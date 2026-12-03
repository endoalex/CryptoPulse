import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../../common/prisma/prisma.service';
import { randomToken, sha256 } from '../../common/utils/api-key.util';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  roles: string[];
  isDeveloper: boolean;
}

@Injectable()
export class TokensService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async issueAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(payload, {
      secret: this.config.get<string>('jwt.accessSecret'),
      expiresIn: this.config.get<string>('jwt.accessTtl'),
    });
  }

  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    return this.jwt.verifyAsync<AccessTokenPayload>(token, {
      secret: this.config.get<string>('jwt.accessSecret'),
    });
  }

  /** Creates a rotating opaque refresh token; only its hash is persisted. */
  async issueRefreshToken(userId: string, meta: { ip?: string; userAgent?: string } = {}) {
    const token = randomToken(48);
    const ttlDays = 30;
    const expiresAt = new Date(Date.now() + ttlDays * 86_400_000);
    await this.prisma.session.create({
      data: {
        userId,
        refreshTokenHash: sha256(token),
        expiresAt,
        ip: meta.ip?.slice(0, 64),
        userAgent: meta.userAgent?.slice(0, 255),
      },
    });
    return { token, expiresAt };
  }

  async rotateRefreshToken(rawToken: string, meta: { ip?: string; userAgent?: string } = {}) {
    const hash = sha256(rawToken);
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: hash } });
    if (!session || session.revokedAt || session.expiresAt < new Date()) return null;
    await this.prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    const next = await this.issueRefreshToken(session.userId, meta);
    return { userId: session.userId, ...next };
  }

  async revokeSession(rawToken: string) {
    const hash = sha256(rawToken);
    await this.prisma.session.updateMany({
      where: { refreshTokenHash: hash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllSessions(userId: string) {
    await this.prisma.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async listSessions(userId: string) {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, ip: true, userAgent: true, createdAt: true, lastUsedAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }
}
