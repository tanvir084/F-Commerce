import {
  Body,
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginAttemptsService } from './login-attempts.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { JwtAuthGuard, AuthenticatedUser } from './jwt-auth.guard';
import { CurrentUser } from './current-user.decorator';

const clientIp = (req: Request) => req.ip ?? req.socket?.remoteAddress ?? 'unknown';

// Credential endpoints are the prime target for automated abuse.
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly attempts: LoginAttemptsService,
  ) {}

  // Each signup creates a whole shop — keep tenant-spam slow.
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('signup')
  signup(@Body() dto: SignupDto) {
    return this.auth.signup(dto);
  }

  @Post('login')
  async login(@Body() dto: LoginDto, @Req() req: Request) {
    const ip = clientIp(req);
    const wait = this.attempts.blockedFor(dto.email, ip);
    if (wait > 0) {
      throw new HttpException(
        `Too many failed attempts — try again in ${Math.ceil(wait / 60)} minute(s)`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    try {
      const result = await this.auth.login(dto);
      this.attempts.recordSuccess(dto.email, ip);
      return result;
    } catch (err) {
      this.attempts.recordFailure(dto.email, ip);
      throw err;
    }
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.userId);
  }
}
