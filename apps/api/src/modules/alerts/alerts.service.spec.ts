import { randomUUID } from 'node:crypto';
import { EventEmitter2 } from '@nestjs/event-emitter';
import type { OrderStatus } from '@paramkirana/shared';
import { describe, expect, it, vi } from 'vitest';
import type {
  FcmProvider,
  SmsProvider,
  VoiceCallProvider,
  WhatsAppProvider,
} from '../../adapters/interfaces';
import type { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import type { PrismaService } from '../../common/prisma.service';
import { DOMAIN_EVENTS, type OrderPlacedEvent } from '../../events/domain-events';
import type { AlertQueueAdapter, EscalationJobProcessor } from './alerts-queue.adapter';
import { AlertsService } from './alerts.service';
import {
  DEFAULT_ESCALATION_STEPS_SEC,
  type EscalationJobPayload,
  escalationJobId,
  parseEscalationStepsSec,
} from './escalation-config.util';

interface ScheduledJob {
  jobId: string;
  payload: EscalationJobPayload;
  runAtMs: number;
}

/**
 * Deterministic in-memory virtual-clock queue adapter for testing the full 5-step
 * BullMQ escalation timeline and mid-flight cancellation without a live Valkey server.
 */
class VirtualClockAlertQueue implements AlertQueueAdapter {
  private nowMs = 0;
  private jobs = new Map<string, ScheduledJob>();
  private processor: EscalationJobProcessor | null = null;
  public bulkCalls = 0;

  async enqueueStep(payload: EscalationJobPayload, delayMs: number): Promise<void> {
    const jobId = escalationJobId(payload.orderId, payload.step);
    this.jobs.set(jobId, {
      jobId,
      payload,
      runAtMs: this.nowMs + delayMs,
    });
  }

  async enqueueStepsBulk(
    entries: ReadonlyArray<{ payload: EscalationJobPayload; delayMs: number }>,
  ): Promise<void> {
    this.bulkCalls += 1;
    for (const entry of entries) {
      await this.enqueueStep(entry.payload, entry.delayMs);
    }
  }

  async hasPendingOrderJobs(orderId: string): Promise<boolean> {
    for (const job of this.jobs.values()) {
      if (job.payload.orderId === orderId) {
        return true;
      }
    }
    return false;
  }

  async cancelOrderJobs(orderId: string): Promise<number> {
    let removed = 0;
    for (const [jobId, job] of this.jobs.entries()) {
      if (job.payload.orderId === orderId) {
        this.jobs.delete(jobId);
        removed += 1;
      }
    }
    return removed;
  }

  registerProcessor(processor: EscalationJobProcessor): void {
    this.processor = processor;
  }

  async close(): Promise<void> {
    this.jobs.clear();
  }

  getScheduledJobs(): ScheduledJob[] {
    return Array.from(this.jobs.values()).sort((a, b) => a.runAtMs - b.runAtMs);
  }

  async advanceToMs(targetMs: number): Promise<void> {
    this.nowMs = targetMs;
    const due = Array.from(this.jobs.values())
      .filter((job) => job.runAtMs <= this.nowMs)
      .sort((a, b) => a.runAtMs - b.runAtMs || a.payload.step - b.payload.step);

    for (const job of due) {
      if (!this.jobs.has(job.jobId)) {
        continue;
      }
      this.jobs.delete(job.jobId);
      if (this.processor) {
        await this.processor(job.payload);
      }
    }
  }
}

function createAlertsTestHarness(options?: {
  initialStatus?: OrderStatus;
  whatsappOptIn?: boolean;
  whatsappNumber?: string | null;
  escalationFlagValue?: unknown;
}) {
  const storeId = randomUUID();
  const orderId = randomUUID();
  const ownerUserId = randomUUID();
  let currentStatus: OrderStatus = options?.initialStatus ?? 'PLACED';
  const messageLogs: Array<Record<string, unknown>> = [];
  const orderEvents: Array<Record<string, unknown>> = [];

  const mockTx = {
    store: {
      findUnique: vi.fn().mockResolvedValue({
        id: storeId,
        ownerUserId,
        city: 'Bengaluru',
        phone: '+919876543210',
        whatsappNumber: options?.whatsappNumber ?? '+919876543210',
        whatsappOptIn: options?.whatsappOptIn ?? true,
      }),
    },
    refreshSession: {
      findMany: vi.fn().mockResolvedValue([
        { fcmToken: 'fcm-token-owner-1' },
        { fcmToken: 'fcm-token-owner-2' },
      ]),
    },
    order: {
      findFirst: vi.fn().mockImplementation(async () => ({
        id: orderId,
        orderNumber: 'PK-20261212-0001',
        status: currentStatus,
        totalPaise: 32_500,
      })),
      findMany: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn().mockImplementation(async ({ where, data }) => {
        if (where.status === currentStatus) {
          currentStatus = data.status as OrderStatus;
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
    orderEvent: {
      create: vi.fn().mockImplementation(async ({ data }) => {
        orderEvents.push(data as Record<string, unknown>);
        return { id: randomUUID() };
      }),
    },
    messageLog: {
      findMany: vi.fn().mockImplementation(async () =>
        messageLogs.map((l) => ({
          templateKey: l['templateKey'],
          channel: l['channel'],
        })),
      ),
      create: vi.fn().mockImplementation(async ({ data }) => {
        messageLogs.push(data as Record<string, unknown>);
        return { id: randomUUID() };
      }),
    },
  };

  const prisma = {
    withSystem: async <T>(fn: (tx: unknown) => Promise<T>) => fn(mockTx),
    withStore: async <T>(_sid: string, fn: (tx: unknown) => Promise<T>) => fn(mockTx),
  } as unknown as PrismaService;

  const featureFlags = {
    resolveFlagValue: vi
      .fn()
      .mockResolvedValue(
        options?.escalationFlagValue ?? { stepsSec: [...DEFAULT_ESCALATION_STEPS_SEC] },
      ),
  } as unknown as FeatureFlagResolverService;

  const eventEmitter = new EventEmitter2();
  const queue = new VirtualClockAlertQueue();

  const fcmProvider: FcmProvider & { sendHighPriorityData: ReturnType<typeof vi.fn> } = {
    sendHighPriorityData: vi.fn().mockResolvedValue({
      providerMessageId: 'fcm-msg-1',
      delivered: true,
    }),
  };
  const whatsAppProvider: WhatsAppProvider & { sendTemplate: ReturnType<typeof vi.fn> } = {
    sendTemplate: vi.fn().mockResolvedValue({
      providerMessageId: 'wa-msg-1',
      delivered: true,
    }),
  };
  const smsProvider: SmsProvider & {
    sendOtp: ReturnType<typeof vi.fn>;
    sendOrderAlertNudge: ReturnType<typeof vi.fn>;
  } = {
    sendOtp: vi.fn().mockResolvedValue({ providerMessageId: 'sms-otp-1', delivered: true }),
    sendOrderAlertNudge: vi.fn().mockResolvedValue({
      providerMessageId: 'sms-nudge-1',
      delivered: true,
    }),
  };
  const voiceCallProvider: VoiceCallProvider & {
    triggerAutomatedOrderCall: ReturnType<typeof vi.fn>;
  } = {
    triggerAutomatedOrderCall: vi.fn().mockResolvedValue({
      providerMessageId: 'call-1',
      delivered: true,
    }),
  };

  const service = new AlertsService(
    prisma,
    featureFlags,
    eventEmitter,
    queue,
    fcmProvider,
    whatsAppProvider,
    smsProvider,
    voiceCallProvider,
  );
  service.onModuleInit();

  const orderPlacedEvent: OrderPlacedEvent = {
    orderId,
    orderNumber: 'PK-20261212-0001',
    storeId,
    totalPaise: 32_500,
    itemCount: 3,
    fulfillmentType: 'PICKUP',
    placedAt: new Date().toISOString(),
  };

  return {
    storeId,
    orderId,
    orderPlacedEvent,
    service,
    queue,
    mockTx,
    eventEmitter,
    fcmProvider,
    whatsAppProvider,
    smsProvider,
    voiceCallProvider,
    messageLogs,
    orderEvents,
    getStatus: () => currentStatus,
    setStatus: (status: OrderStatus) => {
      currentStatus = status;
    },
  };
}

describe('B-04 Order Alert & Escalation Ladder Engine', () => {
  it('parses configurable escalation timings and falls back safely on invalid flag values', () => {
    expect(parseEscalationStepsSec({ stepsSec: [0, 45, 90, 150, 240] })).toEqual([
      0, 45, 90, 150, 240,
    ]);
    expect(parseEscalationStepsSec([0, 30, 60, 120, 180])).toEqual([0, 30, 60, 120, 180]);
    expect(parseEscalationStepsSec({ invalid: true })).toEqual(DEFAULT_ESCALATION_STEPS_SEC);
    expect(escalationJobId('order-123', 2)).toBe('escalation:order-123:step-2');
  });

  it('executes the full 5-step escalation timeline and auto-declines at 5 minutes (DECLINED_TIMEOUT)', async () => {
    const h = createAlertsTestHarness({ whatsappOptIn: true });
    const statusEmitSpy = vi.spyOn(h.eventEmitter, 'emit');

    await h.service.handleOrderPlaced(h.orderPlacedEvent);
    expect(h.queue.getScheduledJobs().map((j) => j.runAtMs)).toEqual([
      0, 60_000, 120_000, 180_000, 300_000,
    ]);

    // Step 0 (0s): high-priority data-only FCM
    await h.queue.advanceToMs(0);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenCalledTimes(1);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenLastCalledWith({
      tokens: ['fcm-token-owner-1', 'fcm-token-owner-2'],
      data: expect.objectContaining({
        type: 'NEW_ORDER',
        orderId: h.orderId,
        escalationStep: '0',
      }),
    });

    // Step 1 (60s): repeat high-priority FCM
    await h.queue.advanceToMs(60_000);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenCalledTimes(2);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ escalationStep: '1' }),
      }),
    );

    // Step 2 (120s): WhatsApp nudge (since store opted in)
    await h.queue.advanceToMs(120_000);
    expect(h.whatsAppProvider.sendTemplate).toHaveBeenCalledTimes(1);
    expect(h.smsProvider.sendOrderAlertNudge).not.toHaveBeenCalled();

    // Step 3 (180s): automated voice call
    await h.queue.advanceToMs(180_000);
    expect(h.voiceCallProvider.triggerAutomatedOrderCall).toHaveBeenCalledTimes(1);

    // Step 4 (300s): atomic DECLINED_TIMEOUT + OrderEvent(SYSTEM) + CANCEL_ALARM FCM + Socket.IO event
    await h.queue.advanceToMs(300_000);
    expect(h.getStatus()).toBe('DECLINED_TIMEOUT');
    expect(h.orderEvents).toHaveLength(1);
    expect(h.orderEvents[0]).toMatchObject({
      fromStatus: 'PLACED',
      toStatus: 'DECLINED_TIMEOUT',
      actorType: 'SYSTEM',
    });
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenCalledTimes(3);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: 'CANCEL_ALARM',
          reason: 'DECLINED_TIMEOUT',
        }),
      }),
    );
    expect(statusEmitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_STATUS_CHANGED,
      expect.objectContaining({
        orderId: h.orderId,
        previousStatus: 'PLACED',
        status: 'DECLINED_TIMEOUT',
      }),
    );

    // Every MessageLog masks phone numbers (no raw +919876543210)
    expect(h.messageLogs).toHaveLength(5);
    for (const log of h.messageLogs) {
      expect(log['recipientMasked']).toBe('98XXXX3210');
    }
  });

  it('uses SMS fallback at Step 2 when store has not opted into WhatsApp', async () => {
    const h = createAlertsTestHarness({ whatsappOptIn: false });
    await h.service.handleOrderPlaced(h.orderPlacedEvent);

    await h.queue.advanceToMs(120_000);
    expect(h.whatsAppProvider.sendTemplate).not.toHaveBeenCalled();
    expect(h.smsProvider.sendOrderAlertNudge).toHaveBeenCalledTimes(1);
    expect(h.messageLogs.some((l) => l['channel'] === 'SMS')).toBe(true);
  });

  it('cancels steps 2, 3, and 4 cleanly when owner accepts at 90 seconds', async () => {
    const h = createAlertsTestHarness({ whatsappOptIn: true });
    await h.service.handleOrderPlaced(h.orderPlacedEvent);

    // Steps 0 and 1 run at 0s and 60s
    await h.queue.advanceToMs(60_000);
    expect(h.fcmProvider.sendHighPriorityData).toHaveBeenCalledTimes(2);
    expect(h.queue.getScheduledJobs()).toHaveLength(3);

    // At 90s: owner accepts order and escalation cancel event fires
    h.setStatus('ACCEPTED');
    await h.service.handleEscalationCancel({
      orderId: h.orderId,
      storeId: h.storeId,
      reason: 'ACCEPTED',
      cancelledAt: new Date().toISOString(),
    });
    expect(h.queue.getScheduledJobs()).toHaveLength(0);

    // Advance past 5 min -> zero WhatsApp/SMS/Voice/Auto-decline triggered
    await h.queue.advanceToMs(360_000);
    expect(h.whatsAppProvider.sendTemplate).not.toHaveBeenCalled();
    expect(h.smsProvider.sendOrderAlertNudge).not.toHaveBeenCalled();
    expect(h.voiceCallProvider.triggerAutomatedOrderCall).not.toHaveBeenCalled();
    expect(h.getStatus()).toBe('ACCEPTED');
    expect(h.orderEvents).toHaveLength(0);

    // Even if a stale job arrives directly at the worker, DB re-check aborts safely
    const staleResult = await h.service.processEscalationJob({
      orderId: h.orderId,
      storeId: h.storeId,
      orderNumber: h.orderPlacedEvent.orderNumber,
      totalPaise: h.orderPlacedEvent.totalPaise,
      step: 4,
    });
    expect(staleResult).toEqual({
      executed: false,
      step: 4,
      skippedReason: 'ORDER_NOT_PLACED',
    });
    expect(h.getStatus()).toBe('ACCEPTED');
  });

  it('reads custom escalation delays dynamically from FeatureFlag("order_escalation_config")', async () => {
    const h = createAlertsTestHarness({
      escalationFlagValue: { stepsSec: [0, 30, 75, 135, 240] },
    });

    const scheduledSteps = await h.service.scheduleEscalation(h.orderPlacedEvent);
    expect(scheduledSteps).toEqual([0, 30, 75, 135, 240]);
    expect(h.queue.getScheduledJobs().map((j) => j.runAtMs)).toEqual([
      0, 30_000, 75_000, 135_000, 240_000,
    ]);
    expect(h.queue.bulkCalls).toBe(1);
  });

  it('still emits ORDER_STATUS_CHANGED after auto-decline even if CANCEL_ALARM FCM or MessageLog throws', async () => {
    const h = createAlertsTestHarness({ whatsappOptIn: true });
    const statusEmitSpy = vi.spyOn(h.eventEmitter, 'emit');
    h.fcmProvider.sendHighPriorityData.mockRejectedValueOnce(new Error('FCM network timeout'));

    const res = await h.service.processEscalationJob({
      orderId: h.orderId,
      storeId: h.storeId,
      orderNumber: h.orderPlacedEvent.orderNumber,
      totalPaise: h.orderPlacedEvent.totalPaise,
      step: 4,
    });

    expect(res).toEqual({ executed: true, step: 4, action: 'AUTO_DECLINED' });
    expect(h.getStatus()).toBe('DECLINED_TIMEOUT');
    expect(statusEmitSpy).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_STATUS_CHANGED,
      expect.objectContaining({
        orderId: h.orderId,
        previousStatus: 'PLACED',
        status: 'DECLINED_TIMEOUT',
      }),
    );

    // Also verify resilience when MessageLog creation throws
    const h2 = createAlertsTestHarness({ whatsappOptIn: true });
    const statusEmitSpy2 = vi.spyOn(h2.eventEmitter, 'emit');
    h2.mockTx.messageLog.create.mockRejectedValueOnce(new Error('Transient DB blip'));

    const res2 = await h2.service.processEscalationJob({
      orderId: h2.orderId,
      storeId: h2.storeId,
      orderNumber: h2.orderPlacedEvent.orderNumber,
      totalPaise: h2.orderPlacedEvent.totalPaise,
      step: 4,
    });

    expect(res2).toEqual({ executed: true, step: 4, action: 'AUTO_DECLINED' });
    expect(h2.getStatus()).toBe('DECLINED_TIMEOUT');
    expect(statusEmitSpy2).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_STATUS_CHANGED,
      expect.objectContaining({
        orderId: h2.orderId,
        status: 'DECLINED_TIMEOUT',
      }),
    );
  });

  it('reconciles orphaned PLACED orders that missed initial queue scheduling and auto-declines overdue ones', async () => {
    const h = createAlertsTestHarness({ whatsappOptIn: true });
    const now = new Date('2026-12-13T10:05:00.000Z');
    const placed30sAgo = new Date(now.getTime() - 30_000);

    // Orphaned PLACED order with zero jobs in queue (e.g. Valkey outage during checkout)
    h.mockTx.order.findMany.mockResolvedValueOnce([
      {
        id: h.orderId,
        storeId: h.storeId,
        orderNumber: h.orderPlacedEvent.orderNumber,
        totalPaise: h.orderPlacedEvent.totalPaise,
        placedAt: placed30sAgo,
        store: { city: 'Bengaluru' },
      },
    ]);

    const summary1 = await h.service.reconcileOrphanedPlacedOrders(now);
    expect(summary1).toEqual({ scanned: 1, rescheduled: 1, autoDeclined: 0 });
    expect(h.queue.bulkCalls).toBe(1);
    // Delays adjusted for 30s elapsed: [0, 30s, 90s, 150s, 270s]
    expect(h.queue.getScheduledJobs().map((j) => j.runAtMs)).toEqual([
      0, 30_000, 90_000, 150_000, 270_000,
    ]);

    // If order is already past the 5-minute timeout, sweeper auto-declines directly even if queue is empty
    const h2 = createAlertsTestHarness({ whatsappOptIn: true });
    const statusEmitSpy2 = vi.spyOn(h2.eventEmitter, 'emit');
    const placed6mAgo = new Date(now.getTime() - 360_000);
    h2.mockTx.order.findMany.mockResolvedValueOnce([
      {
        id: h2.orderId,
        storeId: h2.storeId,
        orderNumber: h2.orderPlacedEvent.orderNumber,
        totalPaise: h2.orderPlacedEvent.totalPaise,
        placedAt: placed6mAgo,
        store: { city: 'Bengaluru' },
      },
    ]);

    const summary2 = await h2.service.reconcileOrphanedPlacedOrders(now);
    expect(summary2).toEqual({ scanned: 1, rescheduled: 0, autoDeclined: 1 });
    expect(h2.getStatus()).toBe('DECLINED_TIMEOUT');
    expect(statusEmitSpy2).toHaveBeenCalledWith(
      DOMAIN_EVENTS.ORDER_STATUS_CHANGED,
      expect.objectContaining({ orderId: h2.orderId, status: 'DECLINED_TIMEOUT' }),
    );
  });
});
