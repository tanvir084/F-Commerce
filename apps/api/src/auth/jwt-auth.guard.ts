import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthTokenPayload } from './auth.service';

import { UserRole } from '../schemas';

export interface AuthenticatedUser {
  userId: string;
  shopId: string;
  role: UserRole;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers.authorization;

    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    try {
      const payload = this.jwt.verify<AuthTokenPayload>(header.slice(7));
      // Customer tokens are signed with the same secret and also carry a
      // shopId — without this check a buyer's token would open the whole
      // seller dashboard. (Tokens issued before `typ` existed have all
      // expired — the 7-day TTL passed — so no grace period remains.)
      if (payload.typ !== 'seller') {
        throw new UnauthorizedException('Not a seller token');
      }
      request.user = {
        userId: payload.sub,
        shopId: payload.shopId,
        // Tokens issued before roles existed default to owner.
        role: payload.role ?? 'owner',
      } satisfies AuthenticatedUser;
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
