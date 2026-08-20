import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { ShopDocument, UserDocument, UserRole } from '../schemas';
import { ShopRepository } from '../database/repositories/shop.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { slugify } from '../common/slugify';
import { PlanService } from '../billing/plan.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 10;

export interface AuthTokenPayload {
  sub: string;
  shopId: string;
  role?: UserRole;
  /** Distinguishes seller tokens from customer tokens (same secret). */
  typ?: 'seller';
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly shops: ShopRepository,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async signup(dto: SignupDto) {
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('Email already registered');
    }

    const isOperator = this.isSuperAdminEmail(dto.email);
    const shop = await this.shops.create({
      name: { bn: dto.shopNameBn, en: dto.shopNameEn },
      slug: await this.uniqueSlug(dto.shopNameEn),
      contactPhone: dto.contactPhone,
      // Every new shop gets a full-featured trial.
      ...PlanService.trialDefaults(),
      // The operator's own shop is a placeholder, not a seller.
      internal: isOperator,
    });

    try {
      const user = await this.users.create({
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        shopId: shop._id,
        // The platform operator is promoted by configuration, never by
        // signing up with a chosen email.
        role: isOperator ? 'superadmin' : 'owner',
      });
      return this.buildAuthResult(user, shop);
    } catch (err) {
      // Signup raced another request for the same email — undo the shop.
      await this.shops.deleteById(shop._id);
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('Email already registered');
      }
      throw err;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.users.findByEmail(dto.email);
    if (!user || !(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found for this account');

    return this.buildAuthResult(user, shop);
  }

  /** SUPER_ADMIN_EMAIL from config — the only way to become superadmin. */
  private isSuperAdminEmail(email: string): boolean {
    const configured = this.config.get<string>('SUPER_ADMIN_EMAIL');
    if (!configured) return false;
    return configured.toLowerCase().trim() === email.toLowerCase().trim();
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException();

    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found for this account');

    return {
      email: user.email,
      role: user.role ?? 'owner',
      shop: this.shopView(shop),
    };
  }

  private buildAuthResult(user: UserDocument, shop: ShopDocument) {
    const payload: AuthTokenPayload = {
      sub: user._id.toString(),
      shopId: shop._id.toString(),
      role: user.role ?? 'owner',
      typ: 'seller',
    };
    return {
      token: this.jwt.sign(payload),
      role: user.role ?? 'owner',
      shop: this.shopView(shop),
    };
  }

  private shopView(shop: ShopDocument) {
    return {
      id: shop._id.toString(),
      slug: shop.slug,
      name: shop.name,
      contactPhone: shop.contactPhone,
    };
  }

  /** "Tech Mohol" → "tech-mohol", "tech-mohol-2", … ; Bengali-only → "shop-…". */
  private async uniqueSlug(shopNameEn: string): Promise<string> {
    const base = slugify(shopNameEn) || 'shop';
    if (!(await this.shops.slugExists(base))) return base;

    for (let n = 2; n < 100; n++) {
      const candidate = `${base}-${n}`;
      if (!(await this.shops.slugExists(candidate))) return candidate;
    }
    throw new ConflictException('Could not allocate a unique shop slug');
  }
}
