import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import { MembershipGuard } from '../../common/guards/membership.guard.js';
import { RolesGuard } from '../../common/guards/roles.guard.js';
import { Company } from '../companies/entities/company.entity.js';
import { Membership } from '../memberships/entities/membership.entity.js';
import { User } from '../users/entities/user.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { LoginAttempt } from './entities/login-attempt.entity.js';
import { PasswordResetToken } from './entities/password-reset-token.entity.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { RateLimitService } from './rate-limit.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    // Secrets are passed per call (access vs refresh), so no global config.
    JwtModule.register({}),
    TypeOrmModule.forFeature([
      User,
      Company,
      Membership,
      RefreshToken,
      LoginAttempt,
      PasswordResetToken,
    ]),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    RateLimitService,
    // Order matters: authenticate, then scope to the membership, then roles.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: MembershipGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [TokenService],
})
export class AuthModule {}
