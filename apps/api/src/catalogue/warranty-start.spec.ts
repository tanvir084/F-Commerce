import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { AuthModule } from '../auth/auth.module';
import { ShopModule } from '../shop/shop.module';
import { PublicModule } from '../public/public.module';
import { OrdersModule } from '../orders/orders.module';
import { CatalogueModule } from './catalogue.module';

jest.setTimeout(120_000);

process.env.JWT_SECRET = 'test-secret';

const DAY = 86_400_000;

/**
 * A QR sticker is only worth printing if the page behind it is right at the
 * moment a buyer scans it. The failure this covers is mundane and common: the
 * seller graded the unit, printed the sticker, and never filled in a warranty
 * start date — so the buyer scans and reads "no warranty information".
 * Linking the unit to the sale lets delivery start the clock instead.
 */
describe('warranty starts on delivery (e2e)', () => {
  let mongod: MongoMemoryServer;
  let app: INestApplication;
  let token: string;
  let productId: string;

  const auth = () => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  /** A product with a 6-month default warranty and stock to sell. */
  async function makeProduct(name: string, warrantyMonths = 6) {
    const res = await http()
      .post('/products')
      .set(auth())
      .send({
        name,
        category: 'router',
        condition: 'pre-owned',
        pricePoisha: 450000,
        stock: 5,
        warrantyMonths,
      })
      .expect(201);
    return res.body.id as string;
  }

  async function makeUnit(pid: string, body: Record<string, unknown> = {}) {
    const res = await http()
      .post(`/products/${pid}/units`)
      .set(auth())
      .send({ healthPercent: 92, grade: 'A', ...body })
      .expect(201);
    return res.body;
  }

  async function makeOrder(pid: string, buyerName = 'Rahim') {
    const res = await http()
      .post('/orders')
      .set(auth())
      .send({
        buyerName,
        buyerPhone: '01711111111',
        channel: 'pickup',
        items: [{ productId: pid, qty: 1 }],
      })
      .expect(201);
    return res.body.id as string;
  }

  const deliver = (orderId: string) =>
    http().patch(`/orders/${orderId}`).set(auth()).send({ status: 'delivered' });

  const verify = (slug: string) => http().get(`/public/verify/${slug}`);

  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(mongod.getUri()),
        AuthModule,
        CatalogueModule,
        ShopModule,
        OrdersModule,
        PublicModule,
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();

    const signup = await http().post('/auth/signup').send({
      email: 'warranty-start@example.com',
      password: 'password123',
      shopNameBn: 'টেক মহল',
      shopNameEn: 'Warranty Shop',
      contactPhone: '01700000000',
    });
    token = signup.body.token;
    productId = await makeProduct('Archer C6 (used)');
  });

  afterAll(async () => {
    await app.close();
    await mongod.stop();
  });

  describe('linking a unit to the sale it went out on', () => {
    it('refuses an order that does not exist rather than storing a dead link', async () => {
      const unit = await makeUnit(productId);
      await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ orderId: '65f000000000000000000000' })
        .expect(404);
    });

    it('refuses a malformed order id', async () => {
      const unit = await makeUnit(productId);
      await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ orderId: 'not-an-id' })
        .expect(400);
    });

    it("refuses another shop's order — a link is a tenancy boundary too", async () => {
      const other = await http().post('/auth/signup').send({
        email: 'warranty-other@example.com',
        password: 'password123',
        shopNameBn: 'অন্য দোকান',
        shopNameEn: 'Other Shop',
        contactPhone: '01799999999',
      });
      const otherAuth = { Authorization: `Bearer ${other.body.token}` };
      const otherProduct = await http()
        .post('/products')
        .set(otherAuth)
        .send({
          name: 'Their router',
          category: 'router',
          condition: 'new',
          pricePoisha: 300000,
          stock: 2,
        })
        .expect(201);
      const theirOrder = await http()
        .post('/orders')
        .set(otherAuth)
        .send({
          buyerName: 'Karim',
          buyerPhone: '01788888888',
          channel: 'pickup',
          items: [{ productId: otherProduct.body.id, qty: 1 }],
        })
        .expect(201);

      const unit = await makeUnit(productId);
      await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ orderId: theirOrder.body.id })
        .expect(404);
    });

    it('accepts a real order and reports it back on the unit', async () => {
      const unit = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      const res = await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ orderId })
        .expect(200);
      expect(res.body.orderId).toBe(orderId);
      // Not delivered yet — nothing has been handed over, so nothing starts.
      expect(res.body.soldAt).toBeNull();
      expect(res.body.warrantyStart ?? null).toBeNull();
    });
  });

  describe('delivery starts the clock', () => {
    it('fills in a start date the seller never set', async () => {
      const unit = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);

      const before = Date.now();
      await deliver(orderId).expect(200);

      const page = await verify(unit.publicSlug).expect(200);
      expect(page.body.unit.warrantyStart).not.toBeNull();
      expect(new Date(page.body.unit.warrantyStart).getTime()).toBeGreaterThanOrEqual(
        before - 1000,
      );
      expect(page.body.unit.soldAt).not.toBeNull();
      // Six months of cover from today is comfortably over 150 days.
      expect(page.body.unit.warrantyActive).toBe(true);
      expect(page.body.unit.warrantyDaysLeft).toBeGreaterThan(150);
    });

    it('never overwrites a start date the seller set by hand', async () => {
      const chosen = new Date(Date.now() - 30 * DAY).toISOString();
      const unit = await makeUnit(productId, { warrantyStart: chosen });
      const orderId = await makeOrder(productId);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);
      await deliver(orderId).expect(200);

      const page = await verify(unit.publicSlug).expect(200);
      expect(page.body.unit.warrantyStart.slice(0, 10)).toBe(chosen.slice(0, 10));
      // The sale date is still recorded — it is provenance, not the warranty.
      expect(page.body.unit.soldAt).not.toBeNull();
    });

    it('starts every unit that went out on the same order', async () => {
      const orderId = await makeOrder(productId);
      const units = [await makeUnit(productId), await makeUnit(productId)];
      for (const u of units) {
        await http().patch(`/units/${u.id}`).set(auth()).send({ orderId }).expect(200);
      }
      await deliver(orderId).expect(200);

      for (const u of units) {
        const page = await verify(u.publicSlug).expect(200);
        expect(page.body.unit.warrantyActive).toBe(true);
      }
    });

    it('leaves unlinked units alone', async () => {
      const untouched = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      await deliver(orderId).expect(200);

      const page = await verify(untouched.publicSlug).expect(200);
      expect(page.body.unit.warrantyStart).toBeNull();
      expect(page.body.unit.soldAt).toBeNull();
    });

    it('delivers an order with no linked units without failing', async () => {
      const orderId = await makeOrder(productId);
      const res = await deliver(orderId).expect(200);
      expect(res.body.status).toBe('delivered');
    });

    it('does not invent a warranty on a product that offers none', async () => {
      const noWarranty = await makeProduct('Cable', 0);
      const unit = await makeUnit(noWarranty);
      const orderId = await makeOrder(noWarranty);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);
      await deliver(orderId).expect(200);

      const page = await verify(unit.publicSlug).expect(200);
      // Start date is recorded, but zero months of cover means no end date
      // and no countdown — the page must not imply a warranty exists.
      expect(page.body.unit.warrantyEnd).toBeNull();
      expect(page.body.unit.warrantyDaysLeft).toBeNull();
      expect(page.body.unit.warrantyActive).toBe(false);
    });
  });

  describe('unlinking', () => {
    it('clears the sale date but leaves a running warranty alone', async () => {
      const unit = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);
      await deliver(orderId).expect(200);

      const res = await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ orderId: null })
        .expect(200);
      expect(res.body.orderId).toBeNull();
      expect(res.body.soldAt).toBeNull();
      // The buyer has the unit whatever the paperwork says.
      expect(res.body.warrantyStart).not.toBeNull();

      const page = await verify(unit.publicSlug).expect(200);
      expect(page.body.unit.warrantyActive).toBe(true);
    });

    it('leaves the link untouched when the seller edits something else', async () => {
      const unit = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);

      const res = await http()
        .patch(`/units/${unit.id}`)
        .set(auth())
        .send({ testNotes: 'Ports all tested' })
        .expect(200);
      expect(res.body.orderId).toBe(orderId);
    });
  });

  describe('what the buyer sees on the public page', () => {
    it('counts down while cover remains and reports it as ended after', async () => {
      const live = await makeUnit(productId, {
        warrantyStart: new Date(Date.now() - 10 * DAY).toISOString(),
      });
      const expired = await makeUnit(productId, {
        // Six-month product warranty, started a year ago.
        warrantyStart: new Date(Date.now() - 365 * DAY).toISOString(),
      });

      const livePage = await verify(live.publicSlug).expect(200);
      expect(livePage.body.unit.warrantyActive).toBe(true);
      expect(livePage.body.unit.warrantyDaysLeft).toBeGreaterThan(150);

      const expiredPage = await verify(expired.publicSlug).expect(200);
      expect(expiredPage.body.unit.warrantyActive).toBe(false);
      expect(expiredPage.body.unit.warrantyDaysLeft).toBeLessThan(0);
    });

    it('honours a per-unit override when counting the days', async () => {
      const unit = await makeUnit(productId, {
        warrantyStart: new Date(Date.now() - 5 * DAY).toISOString(),
        warrantyOverride: { value: 10, unit: 'days' },
      });
      const page = await verify(unit.publicSlug).expect(200);
      // 10-day override, 5 days in — not the product's 6 months.
      expect(page.body.unit.warrantyDaysLeft).toBeLessThanOrEqual(5);
      expect(page.body.unit.warrantyActive).toBe(true);
    });

    it('never exposes the order id — a QR page is public', async () => {
      const unit = await makeUnit(productId);
      const orderId = await makeOrder(productId);
      await http().patch(`/units/${unit.id}`).set(auth()).send({ orderId }).expect(200);
      await deliver(orderId).expect(200);

      const page = await verify(unit.publicSlug).expect(200);
      expect(JSON.stringify(page.body)).not.toContain(orderId);
      // …but the buyer's own name and phone must not leak either.
      expect(JSON.stringify(page.body)).not.toContain('01711111111');
    });
  });

  describe('the order picker the seller chooses from', () => {
    it('lists only sales that included this product', async () => {
      const other = await makeProduct('Unrelated switch');
      const mine = await makeOrder(productId, 'Picker Buyer');
      const theirs = await makeOrder(other, 'Someone Else');

      const res = await http().get(`/products/${productId}/orders`).set(auth()).expect(200);
      const ids = res.body.map((o: { id: string }) => o.id);
      expect(ids).toContain(mine);
      expect(ids).not.toContain(theirs);
      expect(res.body[0]).toHaveProperty('buyerName');
      expect(res.body[0]).toHaveProperty('placedAt');
    });

    it('requires authentication', async () => {
      await http().get(`/products/${productId}/orders`).expect(401);
    });
  });
});
