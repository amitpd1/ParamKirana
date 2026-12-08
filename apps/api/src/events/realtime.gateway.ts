import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { JwtTokenService } from '../common/auth/jwt.service';
import { appLogger } from '../common/logger';
import {
  DOMAIN_EVENTS,
  type OrderItemsUpdatedEvent,
  type OrderPlacedEvent,
  type OrderStatusChangedEvent,
  type StoreFlagsUpdatedEvent,
} from './domain-events';

@WebSocketGateway({ namespace: '/realtime', cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayConnection {
  @WebSocketServer()
  server!: Server;

  constructor(private readonly jwtService: JwtTokenService) {}

  async handleConnection(client: Socket): Promise<void> {
    const token = client.handshake.auth?.['token'];
    if (typeof token !== 'string') {
      client.disconnect(true);
      return;
    }

    try {
      const user = await this.jwtService.verifyAccessToken(token);
      client.data = { user };
      if (user.storeId && (user.role === 'OWNER' || user.role === 'STAFF')) {
        await client.join(`store:${user.storeId}`);
      }
    } catch {
      appLogger.warn({ socketId: client.id }, 'Rejected unauthenticated socket connection');
      client.disconnect(true);
    }
  }

  @SubscribeMessage('join.order')
  async handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() body: { orderId?: string },
  ): Promise<{ joined: boolean }> {
    if (typeof body?.orderId === 'string' && body.orderId.length > 0) {
      await client.join(`order:${body.orderId}`);
      return { joined: true };
    }
    return { joined: false };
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
