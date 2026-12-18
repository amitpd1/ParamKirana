'use client';

import { useEffect, useRef, useState } from 'react';
import { type Socket, io } from 'socket.io-client';
import { getSocketBaseUrl } from './api-client';
import type {
  RealtimeOrderItemsUpdatedEvent,
  RealtimeOrderStatusChangedEvent,
  RealtimeStoreFlagsUpdatedEvent,
} from './api-types';

export const REALTIME_EVENTS = {
  JOIN_ORDER: 'join.order',
  ORDER_STATUS_CHANGED: 'order.status_changed',
  ORDER_ITEMS_UPDATED: 'order.items_updated',
  STORE_FLAGS_UPDATED: 'store.flags_updated',
} as const;

export type RealtimeConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface RealtimeSocketHandlers {
  onOrderStatusChanged?: (event: RealtimeOrderStatusChangedEvent) => void;
  onOrderItemsUpdated?: (event: RealtimeOrderItemsUpdatedEvent) => void;
  onStoreFlagsUpdated?: (event: RealtimeStoreFlagsUpdatedEvent) => void;
  onOrderRoomJoined?: (joined: boolean) => void;
  onConnectError?: (error: Error) => void;
  onAuthError?: () => void;
}

export interface RealtimeSocketConfig {
  accessToken: string | null | undefined;
  orderId?: string | null;
  enabled?: boolean;
  socketBaseUrl?: string;
}

export type SocketFactory = (
  url: string,
  options: Parameters<typeof io>[1],
) => Pick<Socket, 'on' | 'off' | 'emit' | 'disconnect' | 'connected'>;

export interface RealtimeConnectionController {
  disconnect: () => void;
}

/**
 * Pure Socket.IO connection helper used by `useRealtimeSocket` (and unit tests).
 * Authenticates via handshake `auth.token`, optionally joins `order:{orderId}` on every
 * connect/reconnect, and detaches all listeners cleanly on `disconnect()`.
 */
export function createRealtimeSocketConnection(
  config: RealtimeSocketConfig,
  handlers: {
    getHandlers: () => RealtimeSocketHandlers;
    onStateChange: (state: RealtimeConnectionState) => void;
  },
  socketFactory: SocketFactory = (url, opts) => io(url, opts),
): RealtimeConnectionController {
  const token = config.accessToken?.trim();
  if (config.enabled === false || !token) {
    handlers.onStateChange('idle');
    return { disconnect: () => undefined };
  }

  const baseUrl = (config.socketBaseUrl ?? getSocketBaseUrl()).replace(/\/+$/, '');
  const namespaceUrl = `${baseUrl}/realtime`;

  handlers.onStateChange('connecting');

  const socket = socketFactory(namespaceUrl, {
    auth: { token },
    withCredentials: true,
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1_000,
    reconnectionDelayMax: 15_000,
  });

  let disposed = false;

  const trimmedOrderId = config.orderId?.trim() || null;

  const joinOrderRoomIfNeeded = () => {
    if (disposed || !trimmedOrderId) {
      return;
    }
    socket.emit(
      REALTIME_EVENTS.JOIN_ORDER,
      { orderId: trimmedOrderId },
      (ack?: { joined?: boolean }) => {
        if (!disposed) {
          handlers.getHandlers().onOrderRoomJoined?.(Boolean(ack?.joined));
        }
      },
    );
  };

  const handleConnect = () => {
    if (disposed) {
      return;
    }
    handlers.onStateChange('connected');
    joinOrderRoomIfNeeded();
  };

  const handleDisconnect = () => {
    if (disposed) {
      return;
    }
    handlers.onStateChange('disconnected');
  };

  const handleConnectError = (error?: Error) => {
    if (disposed) {
      return;
    }
    const err = error instanceof Error ? error : new Error('SOCKET_CONNECT_ERROR');
    handlers.getHandlers().onConnectError?.(err);
    if (err.message === 'UNAUTHORIZED') {
      handlers.onStateChange('disconnected');
      handlers.getHandlers().onAuthError?.();
      socket.disconnect();
      return;
    }
    handlers.onStateChange('reconnecting');
  };

  const handleOrderStatusChanged = (event: RealtimeOrderStatusChangedEvent) => {
    if (!disposed) {
      handlers.getHandlers().onOrderStatusChanged?.(event);
    }
  };

  const handleOrderItemsUpdated = (event: RealtimeOrderItemsUpdatedEvent) => {
    if (!disposed) {
      handlers.getHandlers().onOrderItemsUpdated?.(event);
    }
  };

  const handleStoreFlagsUpdated = (event: RealtimeStoreFlagsUpdatedEvent) => {
    if (!disposed) {
      handlers.getHandlers().onStoreFlagsUpdated?.(event);
    }
  };

  socket.on('connect', handleConnect);
  socket.on('disconnect', handleDisconnect);
  socket.on('connect_error', handleConnectError);
  socket.on(REALTIME_EVENTS.ORDER_STATUS_CHANGED, handleOrderStatusChanged);
  socket.on(REALTIME_EVENTS.ORDER_ITEMS_UPDATED, handleOrderItemsUpdated);
  socket.on(REALTIME_EVENTS.STORE_FLAGS_UPDATED, handleStoreFlagsUpdated);

  if (socket.connected) {
    handleConnect();
  }

  return {
    disconnect: () => {
      if (disposed) {
        return;
      }
      disposed = true;
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off(REALTIME_EVENTS.ORDER_STATUS_CHANGED, handleOrderStatusChanged);
      socket.off(REALTIME_EVENTS.ORDER_ITEMS_UPDATED, handleOrderItemsUpdated);
      socket.off(REALTIME_EVENTS.STORE_FLAGS_UPDATED, handleStoreFlagsUpdated);
      socket.disconnect();
    },
  };
}

export interface UseRealtimeSocketOptions extends RealtimeSocketConfig, RealtimeSocketHandlers {}

export interface UseRealtimeSocketResult {
  connectionState: RealtimeConnectionState;
  isConnected: boolean;
}

/**
 * Connects to ParamKirana's `/realtime` Socket.IO namespace for live order & store flag updates.
 * Automatically disconnects and removes all listeners on unmount or token/order change.
 */
export function useRealtimeSocket(options: UseRealtimeSocketOptions): UseRealtimeSocketResult {
  const {
    accessToken,
    orderId,
    enabled = true,
    socketBaseUrl,
    onOrderStatusChanged,
    onOrderItemsUpdated,
    onStoreFlagsUpdated,
    onOrderRoomJoined,
    onConnectError,
    onAuthError,
  } = options;

  const [connectionState, setConnectionState] = useState<RealtimeConnectionState>('idle');

  const handlersRef = useRef<RealtimeSocketHandlers>({
    onOrderStatusChanged,
    onOrderItemsUpdated,
    onStoreFlagsUpdated,
    onOrderRoomJoined,
    onConnectError,
    onAuthError,
  });

  useEffect(() => {
    handlersRef.current = {
      onOrderStatusChanged,
      onOrderItemsUpdated,
      onStoreFlagsUpdated,
      onOrderRoomJoined,
      onConnectError,
      onAuthError,
    };
  }, [
    onOrderStatusChanged,
    onOrderItemsUpdated,
    onStoreFlagsUpdated,
    onOrderRoomJoined,
    onConnectError,
    onAuthError,
  ]);

  useEffect(() => {
    const controller = createRealtimeSocketConnection(
      { accessToken, orderId, enabled, socketBaseUrl },
      {
        getHandlers: () => handlersRef.current,
        onStateChange: setConnectionState,
      },
    );

    return () => {
      controller.disconnect();
    };
  }, [accessToken, orderId, enabled, socketBaseUrl]);

  return {
    connectionState,
    isConnected: connectionState === 'connected',
  };
}
