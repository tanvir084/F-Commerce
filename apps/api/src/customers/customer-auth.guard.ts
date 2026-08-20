import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

/**
 * Buyer token payload. `typ` is what keeps the two worlds apart: a customer
 * token can never satisfy the seller guard, and vice versa, even though both
 * are signed with the same secret.
 */
export interface CustomerTokenPayload {
  sub: string;
  shopId: string;
  typ: 'customer';
}

export interface AuthenticatedCustomer {
  customerId: string;
  shopId: string;
}

@Injectable()
export class CustomerAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    let payload: CustomerTokenPayload;
    try {
      payload = this.jwt.verify<CustomerTokenPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
    if (payload.typ !== 'customer') {
      throw new UnauthorizedException('Not a customer token');
    }

    request.customer = {
      customerId: payload.sub,
      shopId: payload.shopId,
    } satisfies AuthenticatedCustomer;
    return true;
  }
}
