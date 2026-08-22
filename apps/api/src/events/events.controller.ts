import {
  Controller,
  Get,
  Query,
  Res,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import { AuthenticatedUser, JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ShopEventsService } from './shop-events.service';

/** Short-lived, stream-only token; see /events/token below. */
interface StreamTokenPayload {
  sub: string;
  shopId: string;
  typ: 'stream';
}

const HEARTBEAT_MS = 25_000;

/**
 * Server-Sent Events for the seller dashboard: a new buyer order shows up
 * immediately instead of on the next poll. SSE rather than websockets — the
 * traffic is one-way, it rides plain HTTP, and browsers reconnect on their own.
 */
@Controller('events')
export class EventsController {
  constructor(
    private readonly events: ShopEventsService,
    private readonly jwt: JwtService,
  ) {}

  /**
   * EventSource cannot send an Authorization header, so the stream token has
   * to travel in the URL — where proxies and access logs see it. Never put
   * the real 7-day seller JWT there: this endpoint swaps it (sent normally,
   * in the header) for a 60-second token that can ONLY open the stream.
   */
  @Get('token')
  @UseGuards(JwtAuthGuard)
  streamToken(@CurrentUser() user: AuthenticatedUser) {
    const payload: StreamTokenPayload = {
      sub: user.userId,
      shopId: user.shopId,
      typ: 'stream',
    };
    return { token: this.jwt.sign(payload, { expiresIn: '60s' }) };
  }

  @Get('stream')
  stream(@Query('token') token: string, @Res() res: Response) {
    let payload: StreamTokenPayload;
    try {
      payload = this.jwt.verify<StreamTokenPayload>(token ?? '');
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    // A leaked stream URL is worth 60 seconds of order notifications, not a
    // week of full dashboard access — seller tokens are rejected here.
    if (payload.typ !== 'stream') {
      throw new UnauthorizedException('Not a stream token');
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no'); // don't let a proxy buffer us
    res.flushHeaders();

    const send = (data: unknown) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };
    send({ type: 'ready', at: new Date().toISOString() });

    const unsubscribe = this.events.subscribe(payload.shopId, send);

    // Comment frames keep proxies from closing an idle connection.
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

    res.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
      res.end();
    });
  }
}
