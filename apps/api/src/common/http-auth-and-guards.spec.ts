import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { type INestApplication, Module } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { DevSimulatorController } from '../dev-tools/dev-simulator.controller';
import { OwnerOrdersController } from '../modules/owner-orders/owner-orders.controller';
import { OwnerOrdersService } from '../modules/owner-orders/owner-orders.service';
import { StoresController } from '../modules/stores/stores.controller';
import { StoresService } from '../modules/stores/stores.service';
import { JwtAuthGuard } from './auth/auth.guard';
import { JwtTokenService } from './auth/jwt.service';
import { OtpSecurityService } from './auth/otp.service';
import { PrismaService } from './prisma.service';

const HTTP_TEST_SECRET = 'http-integration-test-jwt-secret-at-least-32-chars-01';
const WRONG_SECRET = 'wrong-signing-secret-for-tamper-test-at-least-32-chars';

interface HttpRequestOptions {
  method?: string;
  path: string;
  headers?: Record<string, string>;
  body?: unknown;
}

interface HttpResponseResult {
  status: number;
  bodyText: string;
  json: unknown;
}

type ExpressHandler = (req: IncomingMessage, res: ServerResponse) => void;

/**
 * Dispatches a real HTTP request through the initialized NestJS Express pipeline
 * (routing, JSON body-parser, JwtAuthGuard, @Roles, ZodValidationPipe, exception filters)
 * without binding a TCP port.
 */
function dispatchHttp(
  handler: ExpressHandler,
  options: HttpRequestOptions,
): Promise<HttpResponseResult> {
  return new Promise((resolve, reject) => {
    const socket = new Socket();
    const req = new IncomingMessage(socket);
    req.method = options.method ?? 'GET';
    req.url = options.path;

    const payload = options.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(options.headers ?? {})) {
      headers[k.toLowerCase()] = v;
    }
    if (payload !== undefined) {
      headers['content-type'] = headers['content-type'] ?? 'application/json';
      headers['content-length'] = String(Buffer.byteLength(payload));
    }
    req.headers = headers;

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];

    const originalWrite = res.write.bind(res);
    const originalEnd = res.end.bind(res);

    res.write = ((chunk: unknown, ...rest: unknown[]) => {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
    }) as ServerResponse['write'];

    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const result = (originalEnd as (...args: unknown[]) => ServerResponse)(chunk, ...rest);
      const bodyText = Buffer.concat(chunks).toString('utf8');
      let json: unknown = undefined;
      try {
        json = bodyText.length > 0 ? JSON.parse(bodyText) : undefined;
      } catch {
        json = undefined;
      }
      resolve({ status: res.statusCode, bodyText, json });
      return result;
    }) as ServerResponse['end'];

    res.on('error', reject);
    handler(req, res);

    if (payload !== undefined) {
      req.push(payload);
    }
    req.push(null);
  });
}

describe('HTTP auth, role guards, validation pipes, and dev-tools gating', () => {
  let app: INestApplication;
  let expressHandler: ExpressHandler;
  let jwtService: JwtTokenService;
  const previousJwtSecret = process.env['JWT_SECRET'];
  const previousEnableDevTools = process.env['ENABLE_DEV_TOOLS'];

  const listOrdersSpy = vi.fn().mockResolvedValue({ orders: [], nextCursor: null });
  const transitionStatusSpy = vi.fn().mockResolvedValue({ order: { status: 'READY' } });
  const getOwnerStoreSpy = vi.fn().mockResolvedValue({ store: { id: 'store-1' } });

  @Module({
    controllers: [OwnerOrdersController, StoresController, DevSimulatorController],
    providers: [
      {
        provide: JwtTokenService,
        useFactory: () => new JwtTokenService(HTTP_TEST_SECRET, 300),
      },
      JwtAuthGuard,
      OtpSecurityService,
      {
        provide: PrismaService,
        useValue: {},
      },
      {
        provide: EventEmitter2,
        useValue: new EventEmitter2(),
      },
      {
        provide: OwnerOrdersService,
        useValue: {
          listOrders: listOrdersSpy,
          transitionOrderStatus: transitionStatusSpy,
          rejectOrder: vi.fn().mockResolvedValue({ order: { status: 'REJECTED' } }),
        },
      },
      {
        provide: StoresService,
        useValue: {
          getOwnerStore: getOwnerStoreSpy,
        },
      },
    ],
  })
  class TestHttpModule {}

  beforeAll(async () => {
    process.env['JWT_SECRET'] = HTTP_TEST_SECRET;
    delete process.env['ENABLE_DEV_TOOLS'];

    // Vitest uses esbuild (which does not emit design:paramtypes); supply constructor metadata
    // matching what `tsc` emits in production builds so NestJS DI wires guards & controllers.
    Reflect.defineMetadata('design:paramtypes', [JwtTokenService, Reflector], JwtAuthGuard);
    Reflect.defineMetadata('design:paramtypes', [OwnerOrdersService], OwnerOrdersController);
    Reflect.defineMetadata('design:paramtypes', [StoresService], StoresController);
    Reflect.defineMetadata(
      'design:paramtypes',
      [PrismaService, OtpSecurityService, EventEmitter2],
      DevSimulatorController,
    );

    app = await NestFactory.create(TestHttpModule, { logger: false });
    await app.init();
    expressHandler = app.getHttpAdapter().getInstance() as ExpressHandler;
    jwtService = app.get(JwtTokenService);
  });

  afterAll(async () => {
    await app.close();
    if (previousJwtSecret === undefined) {
      delete process.env['JWT_SECRET'];
    } else {
      process.env['JWT_SECRET'] = previousJwtSecret;
    }
    if (previousEnableDevTools === undefined) {
      delete process.env['ENABLE_DEV_TOOLS'];
    } else {
      process.env['ENABLE_DEV_TOOLS'] = previousEnableDevTools;
    }
  });

  it('returns 401 when Authorization header is missing or signed with wrong secret', async () => {
    const noAuthRes = await dispatchHttp(expressHandler, { path: '/api/v1/owner/orders' });
    expect(noAuthRes.status).toBe(401);

    const badJwt = new JwtTokenService(WRONG_SECRET, 300);
    const forgedToken = await badJwt.signAccessToken({
      sub: randomUUID(),
      role: 'OWNER',
      deviceId: 'attacker-device',
      storeId: randomUUID(),
    });

    const forgedRes = await dispatchHttp(expressHandler, {
      path: '/api/v1/owner/store',
      headers: { Authorization: `Bearer ${forgedToken}` },
    });
    expect(forgedRes.status).toBe(401);
  });

  it('returns 403 when a CUSTOMER token calls OWNER-only endpoints', async () => {
    const customerToken = await jwtService.signAccessToken({
      sub: randomUUID(),
      role: 'CUSTOMER',
      deviceId: 'web-browser-1',
    });

    const ordersRes = await dispatchHttp(expressHandler, {
      path: '/api/v1/owner/orders',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(ordersRes.status).toBe(403);

    const storeRes = await dispatchHttp(expressHandler, {
      path: '/api/v1/owner/store',
      headers: { Authorization: `Bearer ${customerToken}` },
    });
    expect(storeRes.status).toBe(403);
  });

  it('allows OWNER and STAFF tokens through JwtAuthGuard + @Roles and passes CurrentUser', async () => {
    const storeId = randomUUID();
    const ownerId = randomUUID();
    const ownerToken = await jwtService.signAccessToken({
      sub: ownerId,
      role: 'OWNER',
      deviceId: 'android-owner-1',
      storeId,
    });

    const ownerRes = await dispatchHttp(expressHandler, {
      path: '/api/v1/owner/orders',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    expect(ownerRes.status).toBe(200);
    expect(listOrdersSpy).toHaveBeenCalledWith(
      expect.objectContaining({ sub: ownerId, role: 'OWNER', storeId }),
      expect.objectContaining({ limit: 50 }),
    );

    const staffToken = await jwtService.signAccessToken({
      sub: randomUUID(),
      role: 'STAFF',
      deviceId: 'android-staff-1',
      storeId,
    });

    const staffRes = await dispatchHttp(expressHandler, {
      path: '/api/v1/owner/orders',
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    expect(staffRes.status).toBe(200);
  });

  it('blocks ACCEPTED and REJECTED on POST /api/v1/owner/orders/:id/status with 400 and allows READY', async () => {
    const orderId = randomUUID();
    const ownerToken = await jwtService.signAccessToken({
      sub: randomUUID(),
      role: 'OWNER',
      deviceId: 'android-owner-1',
      storeId: randomUUID(),
    });

    const acceptViaStatus = await dispatchHttp(expressHandler, {
      method: 'POST',
      path: `/api/v1/owner/orders/${orderId}/status`,
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: { toStatus: 'ACCEPTED' },
    });
    expect(acceptViaStatus.status).toBe(400);

    const rejectViaStatus = await dispatchHttp(expressHandler, {
      method: 'POST',
      path: `/api/v1/owner/orders/${orderId}/status`,
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: { toStatus: 'REJECTED' },
    });
    expect(rejectViaStatus.status).toBe(400);

    const emptyRejectReason = await dispatchHttp(expressHandler, {
      method: 'POST',
      path: `/api/v1/owner/orders/${orderId}/reject`,
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: { reason: '' },
    });
    expect(emptyRejectReason.status).toBe(400);

    const readyRes = await dispatchHttp(expressHandler, {
      method: 'POST',
      path: `/api/v1/owner/orders/${orderId}/status`,
      headers: { Authorization: `Bearer ${ownerToken}` },
      body: { toStatus: 'READY' },
    });
    expect(readyRes.status).toBe(200);
    expect(transitionStatusSpy).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'OWNER' }),
      orderId,
      { toStatus: 'READY' },
    );
  });

  it('returns 404 on /api/v1/dev/last-otp when ENABLE_DEV_TOOLS is not explicitly enabled', async () => {
    const res = await dispatchHttp(expressHandler, {
      path: '/api/v1/dev/last-otp?phone=%2B919876543210',
    });
    expect(res.status).toBe(404);
  });
});
