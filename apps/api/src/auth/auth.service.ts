import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { ShopDocument, UserDocument } from '../schemas';
import { ShopRepository } from '../database/repositories/shop.repository';
import { UserRepository } from '../database/repositories/user.repository';
import { slugify } from '../common/slugify';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';

const BCRYPT_ROUNDS = 10;

export interface AuthTokenPayload {
  sub: string;
  shopId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly shops: ShopRepository,
    private readonly jwt: JwtService,
  ) {}

  async signup(dto: SignupDto) {
    if (await this.users.findByEmail(dto.email)) {
      throw new ConflictException('Email already registered');
    }

    const shop = await this.shops.create({
      name: { bn: dto.shopNameBn, en: dto.shopNameEn },
      slug: await this.uniqueSlug(dto.shopNameEn),
      contactPhone: dto.contactPhone,
    });

    try {
      const user = await this.users.create({
        email: dto.email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
        shopId: shop._id,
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

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException();

    const shop = await this.shops.findById(user.shopId);
    if (!shop) throw new NotFoundException('Shop not found for this account');

    return { email: user.email, shop: this.shopView(shop) };
  }

  private buildAuthResult(user: UserDocument, shop: ShopDocument) {
    const payload: AuthTokenPayload = {
      sub: user._id.toString(),
      shopId: shop._id.toString(),
    };
    return { token: this.jwt.sign(payload), shop: this.shopView(shop) };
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
