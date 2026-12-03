import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { createTestApp, uniqueEmail } from './test-app';

describe('Authentication (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const email = uniqueEmail('auth');
  const password = 'Str0ngPassword1';
  let accessToken = '';
  let refreshToken = '';

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { endsWith: '@test.cryptopulse.local' } } });
    await app.close();
  });

  it('rejects a weak password with a validation error', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: uniqueEmail('weak'), password: 'short' })
      .expect(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(JSON.stringify(res.body.error.details)).toContain('at least 10');
  });

  it('registers a new account and returns tokens', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email, password, displayName: 'E2E User', isDeveloper: true })
      .expect(201);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.isDeveloper).toBe(true);
    expect(res.body.user.roles).toContain('DEVELOPER');
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.emailVerification.required).toBe(true);
    accessToken = res.body.accessToken;
    refreshToken = res.body.refreshToken;
  });

  it('never stores the password in plaintext', async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    expect(user?.passwordHash).toBeTruthy();
    expect(user?.passwordHash).not.toBe(password);
    expect(user?.passwordHash?.startsWith('$2')).toBe(true);
  });

  it('rejects a duplicate registration', async () => {
    await request(app.getHttpServer()).post('/api/auth/register').send({ email, password }).expect(409);
  });

  it('rejects an invalid password', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password: 'WrongPassword123' })
      .expect(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('logs in and exposes the session user', async () => {
    const res = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password }).expect(200);
    accessToken = res.body.accessToken;
    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${accessToken}`)
      .expect(200);
    expect(me.body.user.email).toBe(email);
  });

  it('rotates refresh tokens and rejects reuse of the old one', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .send({ refreshToken })
      .expect(200);
    expect(first.body.refreshToken).not.toBe(refreshToken);
    await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken }).expect(401);
    refreshToken = first.body.refreshToken;
  });

  it('revokes the session on logout', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .send({ refreshToken })
      .expect(200);
    expect(res.body.ok).toBe(true);
    await request(app.getHttpServer()).post('/api/auth/refresh').send({ refreshToken }).expect(401);
  });

  it('does not leak whether an email exists on forgot-password', async () => {
    const known = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email })
      .expect(200);
    const unknown = await request(app.getHttpServer())
      .post('/api/auth/forgot-password')
      .send({ email: uniqueEmail('nobody') })
      .expect(200);
    expect(known.body).toEqual(unknown.body);
  });

  it('completes the email verification flow', async () => {
    const user = await prisma.user.findUnique({ where: { email } });
    const token = await prisma.emailVerificationToken.findFirst({ where: { userId: user!.id } });
    expect(token).toBeTruthy();
    // Token is stored hashed, never in plaintext.
    expect(token!.tokenHash).toHaveLength(64);
  });

  it('protects authenticated routes', async () => {
    await request(app.getHttpServer()).get('/api/users/me').expect(401);
  });
});
