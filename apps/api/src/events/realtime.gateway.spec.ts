import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { Server, Socket } from 'socket.io';
import type { AccessTokenPayload, JwtTokenService } from '../common/auth/jwt.service';
import type { PrismaService } from '../common/prisma.service';
import { RealtimeGateway } from './realtime.gateway';

interface MockSocket {
  id: string;
  handshake: { auth?: Record<string, unknown> };
  data: Record<string, unknown>;
  join: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}

function createMockSocket(options?: {
  token?: string;
  user?: AccessTokenPayload;
}): MockSocket {
  return {
    id: `sock-${randomUUID().slice(0, 8)}`,
    handshake: {
      auth: options?.token !== undefined ? { token: options.token } : {},
    },
    data: options?.user ? { user: options.user } : {},
    join: vi.fn().mockResolvedValue(undefined),
    disconnect: vi.fn(),
  };
}

describe('RealtimeGateway authentication & room authorization', () => {
  const storeAId = randomUUID();
  const storeBId = randomUUID();
  const customerAId = randomUUID();
  const customerBId = randomUUID();
  const orderStoreACustomerA = randomUUID();
  const orderStoreBCustomerB = randomUUID();

  const orders = [
    { id: orderStoreACustomerA, storeId: storeAId, customerUserId: customerAId },
    { id: orderStoreBCustomerB, storeId: storeBId, customerUserId: customerBId },
  ];

  function createGateway(verifiedUser?: AccessTokenPayload) {
    const jwtService = {
      verifyAccessToken: vi.fn().mockImplementation(async (token: string) => {
        if (verifiedUser && token === 'valid-token') {
          return verifiedUser;
        }
        throw new Error('Invalid token');
      }),
    } as unknown as JwtTokenService;

    const prisma = {
      withStore: vi.fn().mockImplementation(async (storeId: string, fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            findFirst: vi.fn().mockImplementation(async ({ where }: { where: { id: string; storeId: string } }) => {
              const found = orders.find(
                (o) => o.id === where.id && o.storeId === storeId && o.storeId === where.storeId,
              );
              return found ? { id: found.id } : null;
            }),
          },
        }),
      ),
      withSystem: vi.fn().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          order: {
            findFirst: vi
              .fn()
              .mockImplementation(
                async ({ where }: { where: { id: string; customerUserId?: string } }) => {
                  const found = orders.find(
                    (o) =>
                      o.id === where.id &&
                      (where.customerUserId === undefined ||
                        o.customerUserId === where.customerUserId),
                  );
                  return found ? { id: found.id } : null;
                },
              ),
          },
        }),
      ),
    } as unknown as PrismaService;

    const gateway = new RealtimeGateway(jwtService, prisma);
    return { gateway, jwtService, prisma };
  }

  it('registers Socket.IO auth middleware in afterInit and rejects unauthenticated handshakes', async () => {
    const ownerA: AccessTokenPayload = {
      sub: randomUUID(),
      role: 'OWNER',
      storeId: storeAId,
      deviceId: 'dev-a',
    };
    const { gateway } = createGateway(ownerA);

    type MiddlewareFn = (socket: Socket, next: (err?: Error) => void) => void;
    let capturedMiddleware: MiddlewareFn | null = null;
    const mockServer = {
      use: vi.fn().mockImplementation((fn: MiddlewareFn) => {
        capturedMiddleware = fn;
      }),
    } as unknown as Server;

    gateway.afterInit(mockServer);
    expect(capturedMiddleware).not.toBeNull();

    const runMiddleware = (socket: MockSocket): Promise<Error | undefined> =>
      new Promise((resolve) => {
        capturedMiddleware!(socket as unknown as Socket, (err?: Error) => resolve(err));
      });

    // Missing token is rejected before any event can be processed
    const unauthSocket = createMockSocket();
    const unauthErr = await runMiddleware(unauthSocket);
    expect(unauthErr).toBeInstanceOf(Error);
    expect(unauthSocket.data['user']).toBeUndefined();

    // Valid token populates socket.data.user and calls next() with no error
    const validSocket = createMockSocket({ token: 'valid-token' });
    const validErr = await runMiddleware(validSocket);
    expect(validErr).toBeUndefined();
    expect(validSocket.data['user']).toEqual(ownerA);
  });

  it('joins store room for authenticated OWNER on handleConnection and disconnects unauthenticated sockets', async () => {
    const ownerA: AccessTokenPayload = {
      sub: randomUUID(),
      role: 'OWNER',
      storeId: storeAId,
      deviceId: 'dev-a',
    };
    const { gateway } = createGateway(ownerA);

    const unauthSocket = createMockSocket();
    await gateway.handleConnection(unauthSocket as unknown as Socket);
    expect(unauthSocket.disconnect).toHaveBeenCalledWith(true);
    expect(unauthSocket.join).not.toHaveBeenCalled();

    const validSocket = createMockSocket({ token: 'valid-token' });
    await gateway.handleConnection(validSocket as unknown as Socket);
    expect(validSocket.disconnect).not.toHaveBeenCalled();
    expect(validSocket.join).toHaveBeenCalledWith(`store:${storeAId}`);
  });

  it('rejects join.order when socket is not authenticated or orderId is not a UUID', async () => {
    const { gateway } = createGateway();

    const unauthSocket = createMockSocket();
    const unauthRes = await gateway.handleJoinOrder(unauthSocket as unknown as Socket, {
      orderId: orderStoreACustomerA,
    });
    expect(unauthRes).toEqual({ joined: false });
    expect(unauthSocket.join).not.toHaveBeenCalled();

    const authedSocket = createMockSocket({
      user: { sub: customerAId, role: 'CUSTOMER', deviceId: 'cust-a' },
    });
    const invalidRes = await gateway.handleJoinOrder(authedSocket as unknown as Socket, {
      orderId: 'not-a-uuid',
    });
    expect(invalidRes).toEqual({ joined: false });
    expect(authedSocket.join).not.toHaveBeenCalled();
  });

  it('enforces cross-store isolation on join.order for OWNER and STAFF', async () => {
    const { gateway, prisma } = createGateway();
    const ownerASocket = createMockSocket({
      user: { sub: randomUUID(), role: 'OWNER', storeId: storeAId, deviceId: 'owner-a' },
    });

    // Store A owner CANNOT join Store B's order
    const crossStoreRes = await gateway.handleJoinOrder(ownerASocket as unknown as Socket, {
      orderId: orderStoreBCustomerB,
    });
    expect(crossStoreRes).toEqual({ joined: false });
    expect(ownerASocket.join).not.toHaveBeenCalled();
    expect(prisma.withStore).toHaveBeenCalledWith(storeAId, expect.any(Function));

    // Store A owner CAN join Store A's own order
    const ownStoreRes = await gateway.handleJoinOrder(ownerASocket as unknown as Socket, {
      orderId: orderStoreACustomerA,
    });
    expect(ownStoreRes).toEqual({ joined: true });
    expect(ownerASocket.join).toHaveBeenCalledWith(`order:${orderStoreACustomerA}`);
  });

  it('enforces cross-customer isolation on join.order for CUSTOMER', async () => {
    const { gateway } = createGateway();
    const customerASocket = createMockSocket({
      user: { sub: customerAId, role: 'CUSTOMER', deviceId: 'cust-a' },
    });

    // Customer A CANNOT join Customer B's order
    const otherRes = await gateway.handleJoinOrder(customerASocket as unknown as Socket, {
      orderId: orderStoreBCustomerB,
    });
    expect(otherRes).toEqual({ joined: false });
    expect(customerASocket.join).not.toHaveBeenCalled();

    // Customer A CAN join their own order
    const ownRes = await gateway.handleJoinOrder(customerASocket as unknown as Socket, {
      orderId: orderStoreACustomerA,
    });
    expect(ownRes).toEqual({ joined: true });
    expect(customerASocket.join).toHaveBeenCalledWith(`order:${orderStoreACustomerA}`);
  });

  it('allows ADMIN to join existing orders and rejects non-existent order IDs', async () => {
    const { gateway } = createGateway();
    const adminSocket = createMockSocket({
      user: { sub: randomUUID(), role: 'ADMIN', deviceId: 'admin-1' },
    });

    const missingRes = await gateway.handleJoinOrder(adminSocket as unknown as Socket, {
      orderId: randomUUID(),
    });
    expect(missingRes).toEqual({ joined: false });
    expect(adminSocket.join).not.toHaveBeenCalled();

    const validRes = await gateway.handleJoinOrder(adminSocket as unknown as Socket, {
      orderId: orderStoreBCustomerB,
    });
    expect(validRes).toEqual({ joined: true });
    expect(adminSocket.join).toHaveBeenCalledWith(`order:${orderStoreBCustomerB}`);
  });
});
