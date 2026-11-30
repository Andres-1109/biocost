import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { CookieOptions, Request, Response } from 'express';
import type { ActiveMembership } from '../../common/auth/auth.types.js';
import {
  AllowSelectionToken,
  CurrentMembership,
  CurrentUser,
  type CurrentUserData,
  Public,
} from '../../common/decorators/auth.decorators.js';
import { AuthService, type SessionResult } from './auth.service.js';
import {
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  SelectMembershipDto,
} from './dto/auth.dto.js';
import { TokenService } from './token.service.js';

export const REFRESH_COOKIE = 'biocost_rt';

@Controller('auth')
export class AuthController {
  private readonly cookieOptions: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    config: ConfigService,
  ) {
    const production = config.get<string>('NODE_ENV') === 'production';
    this.cookieOptions = {
      httpOnly: true,
      // Frontend (Vercel) and API (Render) are different sites in production,
      // so the cookie must be SameSite=None, which requires Secure.
      secure: production,
      sameSite: production ? 'none' : 'lax',
      path: '/auth',
    };
  }

  @Public()
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respondWithSession(await this.auth.register(dto), res);
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto);
    if (result.requiresMembershipSelection) return result;
    return {
      requiresMembershipSelection: false,
      ...this.respondWithSession(result, res),
    };
  }

  /** Initial company choice (selection token) or mid-session company switch. */
  @AllowSelectionToken()
  @Post('select-membership')
  @HttpCode(HttpStatus.OK)
  async selectMembership(
    @CurrentUser() user: CurrentUserData,
    @Body() dto: SelectMembershipDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.respondWithSession(
      await this.auth.selectMembership(user.userId, dto.membershipId),
      res,
    );
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      return this.respondWithSession(
        await this.auth.refresh(this.readRefreshCookie(req)),
        res,
      );
    } catch (error) {
      res.clearCookie(REFRESH_COOKIE, this.cookieOptions);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(this.readRefreshCookie(req));
    res.clearCookie(REFRESH_COOKIE, this.cookieOptions);
  }

  @Get('me')
  me(
    @CurrentUser() user: CurrentUserData,
    @CurrentMembership() membership: ActiveMembership,
  ) {
    return this.auth.me(user.userId, membership.membershipId);
  }

  @Public()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    await this.auth.forgotPassword(dto.email);
    return {
      message:
        'Si el correo está registrado, recibirás un enlace para restablecer tu contraseña.',
    };
  }

  @Public()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    await this.auth.resetPassword(dto);
    return { message: 'Contraseña actualizada. Ya puedes iniciar sesión.' };
  }

  @Patch('change-password')
  async changePassword(
    @CurrentUser() user: CurrentUserData,
    @Body() dto: ChangePasswordDto,
  ) {
    await this.auth.changePassword(user, dto);
    return {
      message: 'Contraseña actualizada. Cerramos tus otras sesiones abiertas.',
    };
  }

  /** Sets the refresh cookie and returns the body (access token in body). */
  private respondWithSession(result: SessionResult, res: Response) {
    res.cookie(REFRESH_COOKIE, result.session.refreshToken, {
      ...this.cookieOptions,
      maxAge: this.tokens.refreshTtl,
    });
    return {
      accessToken: result.session.accessToken,
      expiresIn: result.session.expiresIn,
      user: result.user,
      membership: result.membership,
    };
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = req.cookies as Record<string, string> | undefined;
    return cookies?.[REFRESH_COOKIE];
  }
}
