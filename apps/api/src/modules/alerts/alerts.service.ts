import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';
import { maskPhone } from '@paramkirana/shared';
import {
  FCM_PROVIDER,
  type FcmProvider,
  SMS_PROVIDER,
  type SmsProvider,
  VOICE_CALL_PROVIDER,
  type VoiceCallProvider,
  WHATSAPP_PROVIDER,
  type WhatsAppProvider,
} from '../../adapters/interfaces';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import {
  DOMAIN_EVENTS,
  type OrderEscalationCancelEvent,
  type OrderPlacedEvent,
  type OrderStatusChangedEvent,
} from '../../events/domain-events';
import { ALERT_QUEUE_ADAPTER, type AlertQueueAdapter } from './alerts-queue.adapter';
import {
  DEFAULT_ESCALATION_STEPS_SEC,
  ESCALATION_STEPS,
  type EscalationJobPayload,
  EscalationJobPayloadSchema,
  type EscalationStep,
  parseEscalationStepsSec,
} from './escalation-config.util';

export interface EscalationExecutionResult {
  executed: boolean;
  step: EscalationStep;
  action?: 'FCM_STEP_0' | 'FCM_STEP_1' | 'WHATSAPP_NUDGE' | 'SMS_NUDGE' | 'VOICE_CALL' | 'AUTO_DECLINED';
  skippedReason?: 'ORDER_NOT_PLACED' | 'ALREADY_HANDLED' | 'STORE_NOT_FOUND';
}

interface StoreAlertContext {
  storeId: string;
  phone: string;
  whatsappNumber: string | null;
  whatsappOptIn: boolean;
  fcmTokens: string[];
}

@Injectable()
export class AlertsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagResolverService,
    private readonly eventEmitter: EventEmitter2,
    @Inject(ALERT_QUEUE_ADAPTER) private readonly queueAdapter: AlertQueueAdapter,
    @Inject(FCM_PROVIDER) private readonly fcmProvider: FcmProvider,
    @Inject(WHATSAPP_PROVIDER) private readonly whatsAppProvider: WhatsAppProvider,
    @Inject(SMS_PROVIDER) private readonly smsProvider: SmsProvider,
    @Inject(VOICE_CALL_PROVIDER) private readonly voiceCallProvider: VoiceCallProvider,
  ) {}

  onModuleInit(): void {
    this.queueAdapter.registerProcessor(async (rawPayload: unknown) => {
      await this.processEscalationJob(rawPayload);
    });
  }

  @OnEvent(DOMAIN_EVENTS.ORDER_PLACED)
  async handleOrderPlaced(event: OrderPlacedEvent): Promise<void> {
    try {
      await this.scheduleEscalation(event);
    } catch (error) {
      appLogger.error(
        {
          orderId: event.orderId,
          storeId: event.storeId,
          err: error instanceof Error ? error.message : 'Unknown escalation scheduling error',
        },
        'Failed to schedule order escalation jobs',
      );
    }
  }

  @OnEvent(DOMAIN_EVENTS.ORDER_ESCALATION_CANCEL)
  async handleEscalationCancel(event: OrderEscalationCancelEvent): Promise<void> {
    try {
      const removed = await this.cancelEscalation(event.orderId);
      appLogger.info(
        { orderId: event.orderId, storeId: event.storeId, reason: event.reason, removed },
        'Cancelled pending order escalation jobs',
      );
    } catch (error) {
      appLogger.warn(
        {
          orderId: event.orderId,
          storeId: event.storeId,
          err: error instanceof Error ? error.message : 'Unknown escalation cancellation error',
        },
        'Failed to cancel order escalation jobs',
      );
    }
  }

  async scheduleEscalation(event: OrderPlacedEvent): Promise<readonly [number, number, number, number, number]> {
    const store = await this.prisma.withSystem((tx) =>
      tx.store.findUnique({
        where: { id: event.storeId },
        select: { city: true },
      }),
    );

    const rawConfig = await this.featureFlags.resolveFlagValue(
      'order_escalation_config',
      event.storeId,
      store?.city,
      { stepsSec: [...DEFAULT_ESCALATION_STEPS_SEC] },
    );
    const stepsSec = parseEscalationStepsSec(rawConfig);

    for (const step of ESCALATION_STEPS) {
      const payload: EscalationJobPayload = {
        orderId: event.orderId,
        storeId: event.storeId,
        orderNumber: event.orderNumber,
        totalPaise: event.totalPaise,
        step,
      };
      await this.queueAdapter.enqueueStep(payload, stepsSec[step] * 1000);
    }

    appLogger.info(
      {
        orderId: event.orderId,
        storeId: event.storeId,
        stepsSec,
      },
      'Scheduled 5-step order alert escalation ladder',
    );

    return stepsSec;
  }

  async cancelEscalation(orderId: string): Promise<number> {
    return this.queueAdapter.cancelOrderJobs(orderId);
  }

  async processEscalationJob(rawPayload: unknown): Promise<EscalationExecutionResult> {
    const payload = EscalationJobPayloadSchema.parse(rawPayload);

    const order = await this.prisma.withStore(payload.storeId, (tx) =>
      tx.order.findFirst({
        where: { id: payload.orderId, storeId: payload.storeId },
        select: {
          id: true,
          orderNumber: true,
          status: true,
          totalPaise: true,
        },
      }),
    );

    if (!order || order.status !== 'PLACED') {
      await this.cancelEscalation(payload.orderId);
      return {
        executed: false,
        step: payload.step,
        skippedReason: 'ORDER_NOT_PLACED',
      };
    }

    if (payload.step === 4) {
      return this.executeAutoDeclineStep(payload, order.totalPaise);
    }

    const storeContext = await this.loadStoreAlertContext(payload.storeId);
    if (!storeContext) {
      return {
        executed: false,
        step: payload.step,
        skippedReason: 'STORE_NOT_FOUND',
      };
    }

    if (payload.step === 0 || payload.step === 1) {
      return this.executeFcmAlertStep(payload, storeContext);
    }

    if (payload.step === 2) {
      return this.executeNudgeStep(payload, storeContext, order.orderNumber, order.totalPaise);
    }

    return this.executeVoiceCallStep(payload, storeContext, order.orderNumber);
  }

  private async loadStoreAlertContext(storeId: string): Promise<StoreAlertContext | null> {
    return this.prisma.withSystem(async (tx) => {
      const store = await tx.store.findUnique({
        where: { id: storeId },
        select: {
          id: true,
          ownerUserId: true,
          phone: true,
          whatsappNumber: true,
          whatsappOptIn: true,
        },
      });
      if (!store) {
        return null;
      }

      const sessions = await tx.refreshSession.findMany({
        where: {
          userId: store.ownerUserId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          fcmToken: { not: null },
        },
        select: { fcmToken: true },
      });

      const fcmTokens = Array.from(
        new Set(
          sessions
            .map((s) => s.fcmToken)
            .filter((t): t is string => typeof t === 'string' && t.length > 0),
        ),
      );

      return {
        storeId: store.id,
        phone: store.phone,
        whatsappNumber: store.whatsappNumber,
        whatsappOptIn: store.whatsappOptIn,
        fcmTokens,
      };
    });
  }

  private async executeFcmAlertStep(
    payload: EscalationJobPayload,
    ctx: StoreAlertContext,
  ): Promise<EscalationExecutionResult> {
    const templateKey = payload.step === 0 ? 'NEW_ORDER_STEP_0' : 'NEW_ORDER_STEP_1';

    let delivered = false;
    let providerMessageId: string | null = null;
    if (ctx.fcmTokens.length > 0) {
      const res = await this.fcmProvider.sendHighPriorityData({
        tokens: ctx.fcmTokens,
        data: {
          type: 'NEW_ORDER',
          orderId: payload.orderId,
          orderNumber: payload.orderNumber,
          totalPaise: String(payload.totalPaise),
          storeId: payload.storeId,
          escalationStep: String(payload.step),
        },
      });
      delivered = res.delivered;
      providerMessageId = res.providerMessageId;
    }

    await this.prisma.withStore(payload.storeId, (tx) =>
      tx.messageLog.create({
        data: {
          storeId: payload.storeId,
          orderId: payload.orderId,
          channel: 'FCM',
          templateKey,
          recipientMasked: maskPhone(ctx.phone),
          status: delivered ? 'SENT' : 'FAILED',
          providerMessageId,
        },
      }),
    );

    return {
      executed: true,
      step: payload.step,
      action: payload.step === 0 ? 'FCM_STEP_0' : 'FCM_STEP_1',
    };
  }

  private async executeNudgeStep(
    payload: EscalationJobPayload,
    ctx: StoreAlertContext,
    orderNumber: string,
    totalPaise: number,
  ): Promise<EscalationExecutionResult> {
    if (ctx.whatsappOptIn && ctx.whatsappNumber) {
      const res = await this.whatsAppProvider.sendTemplate(ctx.whatsappNumber, 'ORDER_ALERT_NUDGE', {
        orderNumber,
        totalPaise: String(totalPaise),
      });

      await this.prisma.withStore(payload.storeId, (tx) =>
        tx.messageLog.create({
          data: {
            storeId: payload.storeId,
            orderId: payload.orderId,
            channel: 'WHATSAPP',
            templateKey: 'ORDER_ALERT_NUDGE',
            recipientMasked: maskPhone(ctx.whatsappNumber!),
            status: res.delivered ? 'SENT' : 'FAILED',
            providerMessageId: res.providerMessageId,
          },
        }),
      );

      return { executed: true, step: 2, action: 'WHATSAPP_NUDGE' };
    }

    const res = await this.smsProvider.sendOrderAlertNudge(ctx.phone, orderNumber);
    await this.prisma.withStore(payload.storeId, (tx) =>
      tx.messageLog.create({
        data: {
          storeId: payload.storeId,
          orderId: payload.orderId,
          channel: 'SMS',
          templateKey: 'ORDER_ALERT_NUDGE',
          recipientMasked: maskPhone(ctx.phone),
          status: res.delivered ? 'SENT' : 'FAILED',
          providerMessageId: res.providerMessageId,
        },
      }),
    );

    return { executed: true, step: 2, action: 'SMS_NUDGE' };
  }

  private async executeVoiceCallStep(
    payload: EscalationJobPayload,
    ctx: StoreAlertContext,
    orderNumber: string,
  ): Promise<EscalationExecutionResult> {
    const res = await this.voiceCallProvider.triggerAutomatedOrderCall(ctx.phone, orderNumber);

    await this.prisma.withStore(payload.storeId, (tx) =>
      tx.messageLog.create({
        data: {
          storeId: payload.storeId,
          orderId: payload.orderId,
          channel: 'VOICE_CALL',
          templateKey: 'ORDER_ALERT_CALL',
          recipientMasked: maskPhone(ctx.phone),
          status: res.delivered ? 'SENT' : 'FAILED',
          providerMessageId: res.providerMessageId,
        },
      }),
    );

    return { executed: true, step: 3, action: 'VOICE_CALL' };
  }

  private async executeAutoDeclineStep(
    payload: EscalationJobPayload,
    fallbackTotalPaise: number,
  ): Promise<EscalationExecutionResult> {
    const now = new Date();

    const declined = await this.prisma.withStore(payload.storeId, async (tx) => {
      const updated = await tx.order.updateMany({
        where: {
          id: payload.orderId,
          storeId: payload.storeId,
          status: 'PLACED',
        },
        data: {
          status: 'DECLINED_TIMEOUT',
          completedAt: now,
        },
      });

      if (updated.count === 0) {
        return null;
      }

      await tx.orderEvent.create({
        data: {
          orderId: payload.orderId,
          storeId: payload.storeId,
          fromStatus: 'PLACED',
          toStatus: 'DECLINED_TIMEOUT',
          actorType: 'SYSTEM',
          reason: 'Auto-declined after escalation timeout',
        },
      });

      return { totalPaise: fallbackTotalPaise };
    });

    if (!declined) {
      return {
        executed: false,
        step: 4,
        skippedReason: 'ALREADY_HANDLED',
      };
    }

    const storeContext = await this.loadStoreAlertContext(payload.storeId);
    if (storeContext && storeContext.fcmTokens.length > 0) {
      const fcmRes = await this.fcmProvider.sendHighPriorityData({
        tokens: storeContext.fcmTokens,
        data: {
          type: 'CANCEL_ALARM',
          orderId: payload.orderId,
          storeId: payload.storeId,
          reason: 'DECLINED_TIMEOUT',
        },
      });

      await this.prisma.withStore(payload.storeId, (tx) =>
        tx.messageLog.create({
          data: {
            storeId: payload.storeId,
            orderId: payload.orderId,
            channel: 'FCM',
            templateKey: 'CANCEL_ALARM',
            recipientMasked: maskPhone(storeContext.phone),
            status: fcmRes.delivered ? 'SENT' : 'FAILED',
            providerMessageId: fcmRes.providerMessageId,
          },
        }),
      );
    }

    const statusEvent: OrderStatusChangedEvent = {
      orderId: payload.orderId,
      storeId: payload.storeId,
      previousStatus: 'PLACED',
      status: 'DECLINED_TIMEOUT',
      totalPaise: declined.totalPaise,
      updatedAt: now.toISOString(),
    };
    this.eventEmitter.emit(DOMAIN_EVENTS.ORDER_STATUS_CHANGED, statusEvent);

    appLogger.info(
      { orderId: payload.orderId, storeId: payload.storeId },
      'Order auto-declined after escalation timeout',
    );

    return {
      executed: true,
      step: 4,
      action: 'AUTO_DECLINED',
    };
  }
}
