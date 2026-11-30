import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThan, Repository } from 'typeorm';
import { AttemptKind, LoginAttempt } from './entities/login-attempt.entity.js';

export const LOGIN_MAX_FAILURES = 5;
export const LOGIN_BLOCK_MS = 15 * 60 * 1000;
export const RESET_MAX_REQUESTS = 3;
export const RESET_WINDOW_MS = 15 * 60 * 1000;

const minutesLeft = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));

/** Postgres-backed rate limiting over the login_attempts table. */
@Injectable()
export class RateLimitService {
  constructor(
    @InjectRepository(LoginAttempt)
    private readonly attempts: Repository<LoginAttempt>,
  ) {}

  /**
   * Blocks an email for 15 minutes after 5 consecutive failed logins inside a
   * 15-minute window. A success breaks the streak. Blocked requests are not
   * recorded, so the block ends 15 minutes after the 5th failure instead of
   * sliding forward with every retry.
   */
  async assertLoginAllowed(email: string, now = new Date()): Promise<void> {
    const recent = await this.attempts.find({
      where: { email, kind: AttemptKind.LOGIN },
      order: { timestamp: 'DESC' },
      take: LOGIN_MAX_FAILURES,
    });
    if (recent.length < LOGIN_MAX_FAILURES) return;
    if (recent.some((attempt) => attempt.success)) return;

    const newest = recent[0].timestamp.getTime();
    const oldest = recent[recent.length - 1].timestamp.getTime();
    const withinWindow = newest - oldest <= LOGIN_BLOCK_MS;
    const remaining = newest + LOGIN_BLOCK_MS - now.getTime();

    if (withinWindow && remaining > 0) {
      throw new HttpException(
        `Demasiados intentos fallidos. Intenta de nuevo en ${minutesLeft(remaining)} minuto(s).`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async recordLogin(email: string, success: boolean): Promise<void> {
    await this.attempts.insert({ email, kind: AttemptKind.LOGIN, success });
  }

  /** Max 3 password-reset requests per email per 15 minutes; records this one. */
  async consumePasswordResetRequest(
    email: string,
    now = new Date(),
  ): Promise<void> {
    const count = await this.attempts.count({
      where: {
        email,
        kind: AttemptKind.PASSWORD_RESET,
        timestamp: MoreThan(new Date(now.getTime() - RESET_WINDOW_MS)),
      },
    });
    if (count >= RESET_MAX_REQUESTS) {
      throw new HttpException(
        'Ya solicitaste varios enlaces. Espera unos minutos antes de pedir otro.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    await this.attempts.insert({
      email,
      kind: AttemptKind.PASSWORD_RESET,
      success: true,
    });
  }
}
