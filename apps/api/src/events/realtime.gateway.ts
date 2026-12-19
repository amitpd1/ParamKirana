import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { JoinOrderRoomSchema } from '@paramkirana/shared';
import type { Server, Socket } from 'socket.io';
import { type AccessTokenPayload, JwtTokenService } from '../common/auth/jwt.service';
import { resolveAllowedCorsOrigins } from '../common/env-security';
import { appLogger } from '../common/logger';
import { PrismaService } from '../common/prisma.service';
import {
  DOMAIN_EVENTS,
  type OrderItemsUpdatedEvent,
  type OrderPlacedEvent,
  type OrderStatusChangedEvent,
  type StoreFlagsUpdatedEvent,
} from './domain-events';

@WebSocketGateway({
  namespace: '/realtime',
  cors: {
    origin: (
      requestOrigin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      const allowed = resolveAllowedCorsOrigins();
      if (allowed === true || !requestOrigin) {
        callback(null, true);
        return;
      }
      const normalized = requestOrigin.trim().replace(/\/+$/, '');
      callback(null, allowed.includes(normalized));
    },
    credentials: true,
  },
})
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly jwtService: JwtTokenService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Server): void {
    if (typeof server?.use !== 'function') {
      return;
    }

    server.use((socket, next) => {
      void this.authenticateHandshake(socket)
        .then((user) => {
          if (!user) {
            appLogger.warn({ socketId: socket.id }, 'Rejected unauthenticated socket handshake');
            next(new Error('UNAUTHORIZED'));
            return;
          }
          socket.data = { ...(socket.data as Record<string, unknown>), user };
          next();
        })
        .catch(() => {
          appLogger.warn({ socketId: socket.id }, 'Rejected unauthenticated socket handshake');
          next(new Error('UNAUTHORIZED'));
        });
    });
  }

  async handleConnection(client: Socket): Promise<void> {
    let user = this.getAuthenticatedUser(client);
    if (!user) {
      user = await this.authenticateHandshake(client);
      if (!user) {
        appLogger.warn({ socketId: client.id }, 'Rejected unauthenticated socket connection');
        client.disconnect(true);
        return;
      }
      client.data = { ...(client.data as Record<string, unknown>), user };
    }

    if (user.storeId && (user.role === 'OWNER' || user.role === 'STAFF')) {
      await client.join(`store:${user.storeId}`);
    }
  }

  @SubscribeMessage('join.order')
  async handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: unknown,
  ): Promise<{ joined: boolean }> {
    const user = this.getAuthenticatedUser(client);
    if (!user) {
      appLogger.warn({ socketId: client.id }, 'Rejected join.order from unauthenticated socket');
      return { joined: false };
    }

    const parsed = JoinOrderRoomSchema.safeParse(body);
    if (!parsed.success) {
      return { joined: false };
    }

    const { orderId } = parsed.data;
    const authorized = await this.canAccessOrder(user, orderId);
    if (!authorized) {
      appLogger.warn(
        { socketId: client.id, userId: user.sub, role: user.role, orderId },
        'Rejected unauthorized join.order room subscription',
      );
      return { joined: false };
    }

    await client.join(`order:${orderId}`);
    return { joined: true };
  }

  private async authenticateHandshake(client: Socket): Promise<AccessTokenPayload | null> {
    const token = client.handshake?.auth?.['token'];
    if (typeof token !== 'string' || token.length === 0) {
      return null;
    }

    try {
      return await this.jwtService.verifyAccessToken(token);
    } catch {
      return null;
    }
  }

  private getAuthenticatedUser(client: Socket): AccessTokenPayload | null {
    const data = client.data as Record<string, unknown> | undefined;
    const candidate = data?.['user'];
    if (
      typeof candidate === 'object' &&
      candidate !== null &&
      typeof (candidate as Record<string, unknown>)['sub'] === 'string' &&
      typeof (candidate as Record<string, unknown>)['role'] === 'string' &&
      typeof (candidate as Record<string, unknown>)['deviceId'] === 'string'
    ) {
      return candidate as AccessTokenPayload;
    }
    return null;
  }

  private async canAccessOrder(user: AccessTokenPayload, orderId: string): Promise<boolean> {
    if (user.role === 'OWNER' || user.role === 'STAFF') {
      if (!user.storeId) {
        return false;
      }
      const order = await this.prisma.withStore(user.storeId, (tx) =>
        tx.order.findFirst({
          where: { id: orderId, storeId: user.storeId },
          select: { id: true },
        }),
      );
      return order !== null;
    }

    if (user.role === 'CUSTOMER') {
      const order = await this.prisma.withSystem((tx) =>
        tx.order.findFirst({
          where: { id: orderId, customerUserId: user.sub },
          select: { id: true },
        }),
      );
      return order !== null;
    }

    if (user.role === 'ADMIN') {
      const order = await this.prisma.withSystem((tx) =>
        tx.order.findFirst({
          where: { id: orderId },
          select: { id: true },
        }),
      );
      return order !== null;
    }

    return false;
  }

  @OnEvent(DOMAIN_EVENTS.ORDER_PLACED)
  emitOrderPlaced(event: OrderPlacedEvent): void {
    this.server?.to(`store:${event.storeId}`).emit(DOMAIN_EVENTS.ORDER_PLACED, event);
  }

  @OnEvent(DOMAIN_EVENTS.ORDER_STATUS_CHANGED)
  emitOrderStatusChanged(event: OrderStatusChangedEvent): void {
    this.server
      ?.to(`store:${event.storeId}`)
      .to(`order:${event.orderId}`)
      .emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, event);
  }

  @OnEvent(DOMAIN_EVENTS.ORDER_ITEMS_UPDATED)
  emitOrderItemsUpdated(event: OrderItemsUpdatedEvent): void {
    this.server
      ?.to(`store:${event.storeId}`)
      .to(`order:${event.orderId}`)
      .emit(DOMAIN_EVENTS.ORDER_ITEMS_UPDATED, event);
  }

  @OnEvent(DOMAIN_EVENTS.STORE_FLAGS_UPDATED)
  emitStoreFlagsUpdated(event: StoreFlagsUpdatedEvent): void {
    if (event.storeId) {
      this.server?.to(`store:${event.storeId}`).emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, event);
    } else {
      this.server?.emit(DOMAIN_EVENTS.STORE_FLAGS_UPDATED, event);
    }
  }
}
