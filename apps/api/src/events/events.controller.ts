import { Controller, Query, Res, UnauthorizedException, Get } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Response } from 'express';
import { AuthTokenPayload } from '../auth/auth.service';
import { ShopEventsService } from './shop-events.service';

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

  @Get('stream')
  stream(@Query('token') token: string, @Res() res: Response) {
    // EventSource cannot send an Authorization header, so the token arrives
    // as a query parameter and is verified exactly the same way.
    let payload: AuthTokenPayload;
    try {
      payload = this.jwt.verify<AuthTokenPayload>(token ?? '');
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (payload.typ !== undefined && payload.typ !== 'seller') {
      throw new UnauthorizedException('Not a seller token');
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
