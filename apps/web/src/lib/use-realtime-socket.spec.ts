import { describe, expect, it, vi } from 'vitest';
import {
  REALTIME_EVENTS,
  type RealtimeConnectionState,
  type RealtimeSocketHandlers,
  type SocketFactory,
  createRealtimeSocketConnection,
} from './use-realtime-socket';

type Listener = (...args: unknown[]) => void;

function createMockSocket() {
  const listeners = new Map<string, Set<Listener>>();
  const emitted: Array<{ event: string; payload: unknown; ack?: Listener }> = [];
  let connected = false;

  const socket = {
    get connected() {
      return connected;
    },
    on: vi.fn((event: string, fn: Listener) => {
      const set = listeners.get(event) ?? new Set<Listener>();
      set.add(fn);
      listeners.set(event, set);
      return socket;
    }),
    off: vi.fn((event: string, fn: Listener) => {
      listeners.get(event)?.delete(fn);
      return socket;
    }),
    emit: vi.fn((event: string, payload: unknown, ack?: Listener) => {
      emitted.push({ event, payload, ack });
      return socket;
    }),
    disconnect: vi.fn(() => {
      connected = false;
      return socket;
    }),
  };

  return {
    socket,
    emitted,
    listeners,
    trigger(event: string, ...args: unknown[]) {
      if (event === 'connect') {
        connected = true;
      } else if (event === 'disconnect') {
        connected = false;
      }
      for (const fn of listeners.get(event) ?? []) {
        fn(...args);
      }
    },
  };
}

describe('createRealtimeSocketConnection', () => {
  it('stays idle and does not open a socket when accessToken is absent or disabled', () => {
    const factory = vi.fn() as unknown as SocketFactory;
    const states: RealtimeConnectionState[] = [];

    createRealtimeSocketConnection(
      { accessToken: null, orderId: 'ord-1' },
      { getHandlers: () => ({}), onStateChange: (s) => states.push(s) },
      factory,
    );

    expect(factory).not.toHaveBeenCalled();
    expect(states).toEqual(['idle']);
  });

  it('connects to /realtime, joins order room, forwards events, and cleans up on disconnect', () => {
    const mock = createMockSocket();
    const factory: SocketFactory = vi.fn().mockReturnValue(mock.socket);
    const states: RealtimeConnectionState[] = [];
    const onOrderStatusChanged = vi.fn();
    const onOrderItemsUpdated = vi.fn();
    const onStoreFlagsUpdated = vi.fn();
    const onOrderRoomJoined = vi.fn();

    const currentHandlers: RealtimeSocketHandlers = {
      onOrderStatusChanged,
      onOrderItemsUpdated,
      onStoreFlagsUpdated,
      onOrderRoomJoined,
    };

    const controller = createRealtimeSocketConnection(
      {
        accessToken: 'jwt-123',
        orderId: '11111111-1111-4111-8111-111111111111',
        socketBaseUrl: 'http://localhost:4000/',
      },
      {
        getHandlers: () => currentHandlers,
        onStateChange: (s) => states.push(s),
      },
      factory,
    );

    expect(factory).toHaveBeenCalledWith(
      'http://localhost:4000/realtime',
      expect.objectContaining({
        auth: { token: 'jwt-123' },
        withCredentials: true,
      }),
    );
    expect(states).toEqual(['connecting']);

    // Simulate Socket.IO connect + ack
    mock.trigger('connect');
    expect(states).toEqual(['connecting', 'connected']);
    expect(mock.emitted).toHaveLength(1);
    expect(mock.emitted[0]?.event).toBe(REALTIME_EVENTS.JOIN_ORDER);
    expect(mock.emitted[0]?.payload).toEqual({
      orderId: '11111111-1111-4111-8111-111111111111',
    });
    mock.emitted[0]?.ack?.({ joined: true });
    expect(onOrderRoomJoined).toHaveBeenCalledWith(true);

    // Simulate domain events
    const statusEvent = {
      orderId: '11111111-1111-4111-8111-111111111111',
      storeId: 'store-1',
      previousStatus: 'PLACED',
      status: 'ACCEPTED',
      totalPaise: 45_000,
      estimatedReadyMinutes: 15,
      updatedAt: '2026-12-18T08:00:00.000Z',
    };
    mock.trigger(REALTIME_EVENTS.ORDER_STATUS_CHANGED, statusEvent);
    expect(onOrderStatusChanged).toHaveBeenCalledWith(statusEvent);

    const itemsEvent = {
      orderId: '11111111-1111-4111-8111-111111111111',
      storeId: 'store-1',
      removedItems: [],
      adjustedItems: [],
      newTotalPaise: 38_000,
      updatedAt: '2026-12-18T08:05:00.000Z',
    };
    mock.trigger(REALTIME_EVENTS.ORDER_ITEMS_UPDATED, itemsEvent);
    expect(onOrderItemsUpdated).toHaveBeenCalledWith(itemsEvent);

    const flagsEvent = { storeId: 'store-1', flags: { ads_enabled: false } };
    mock.trigger(REALTIME_EVENTS.STORE_FLAGS_UPDATED, flagsEvent);
    expect(onStoreFlagsUpdated).toHaveBeenCalledWith(flagsEvent);

    // Cleanup removes all registered listeners and disconnects socket
    controller.disconnect();
    expect(mock.socket.disconnect).toHaveBeenCalledTimes(1);
    for (const [, set] of mock.listeners.entries()) {
      expect(set.size).toBe(0);
    }

    // Late events after disconnect do not fire handlers
    mock.trigger(REALTIME_EVENTS.ORDER_STATUS_CHANGED, statusEvent);
    expect(onOrderStatusChanged).toHaveBeenCalledTimes(1);
  });

  it('disconnects and invokes onAuthError on UNAUTHORIZED connect_error', () => {
    const mock = createMockSocket();
    const factory: SocketFactory = vi.fn().mockReturnValue(mock.socket);
    const states: RealtimeConnectionState[] = [];
    const onAuthError = vi.fn();

    createRealtimeSocketConnection(
      { accessToken: 'expired-jwt', orderId: ' ord-1 ' },
      {
        getHandlers: () => ({ onAuthError }),
        onStateChange: (s) => states.push(s),
      },
      factory,
    );

    mock.trigger('connect_error', new Error('UNAUTHORIZED'));
    expect(onAuthError).toHaveBeenCalledTimes(1);
    expect(mock.socket.disconnect).toHaveBeenCalledTimes(1);
    expect(states).toEqual(['connecting', 'disconnected']);
  });
});
