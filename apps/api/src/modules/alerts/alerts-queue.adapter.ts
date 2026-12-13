import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import { type ConnectionOptions, type Job, Queue, Worker } from 'bullmq';
import { appLogger } from '../../common/logger';
import {
  ESCALATION_STEPS,
  type EscalationJobPayload,
  ORDER_ALERTS_QUEUE_NAME,
  escalationJobId,
} from './escalation-config.util';

export const ALERT_QUEUE_ADAPTER = Symbol('ALERT_QUEUE_ADAPTER');

export type EscalationJobProcessor = (payload: unknown) => Promise<void>;

export interface EscalationBulkEntry {
  payload: EscalationJobPayload;
  delayMs: number;
}

export interface AlertQueueAdapter {
  enqueueStep(payload: EscalationJobPayload, delayMs: number): Promise<void>;
  enqueueStepsBulk(entries: ReadonlyArray<EscalationBulkEntry>): Promise<void>;
  hasPendingOrderJobs(orderId: string): Promise<boolean>;
  cancelOrderJobs(orderId: string): Promise<number>;
  registerProcessor(processor: EscalationJobProcessor): void;
  close(): Promise<void>;
}

function parseRedisConnection(valkeyUrl: string): ConnectionOptions {
  const parsed = new URL(valkeyUrl);
  const dbPath = parsed.pathname.replace('/', '');
  const db = dbPath ? Number(dbPath) : 0;
  return {
    host: parsed.hostname || 'localhost',
    port: parsed.port ? Number(parsed.port) : 6379,
    ...(parsed.username ? { username: decodeURIComponent(parsed.username) } : {}),
    ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
    ...(Number.isFinite(db) && db > 0 ? { db } : {}),
    maxRetriesPerRequest: null,
  };
}

@Injectable()
export class BullMqAlertQueueAdapter implements AlertQueueAdapter, OnModuleDestroy {
  private readonly queue: Queue | null;
  private worker: Worker | null = null;
  private readonly connection: ConnectionOptions | null;
  private readonly disabled: boolean;

  constructor() {
    this.disabled =
      process.env['SKIP_QUEUE_CONNECT'] === 'true' || process.env['NODE_ENV'] === 'test';
    if (this.disabled) {
      this.connection = null;
      this.queue = null;
      return;
    }

    const valkeyUrl = process.env['VALKEY_URL'] ?? 'redis://localhost:6379';
    this.connection = parseRedisConnection(valkeyUrl);
    this.queue = new Queue(ORDER_ALERTS_QUEUE_NAME, {
      connection: this.connection,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    });
    this.queue.on('error', (err) => {
      appLogger.error({ err: err.message }, 'Order alerts BullMQ queue error');
    });
  }

  async enqueueStep(payload: EscalationJobPayload, delayMs: number): Promise<void> {
    if (!this.queue) {
      return;
    }

    const jobId = escalationJobId(payload.orderId, payload.step);
    await this.queue.add(`step-${payload.step}`, payload, {
      jobId,
      delay: Math.max(0, delayMs),
    });
  }

  async enqueueStepsBulk(entries: ReadonlyArray<EscalationBulkEntry>): Promise<void> {
    if (!this.queue || entries.length === 0) {
      return;
    }

    await this.queue.addBulk(
      entries.map(({ payload, delayMs }) => ({
        name: `step-${payload.step}`,
        data: payload,
        opts: {
          jobId: escalationJobId(payload.orderId, payload.step),
          delay: Math.max(0, delayMs),
        },
      })),
    );
  }

  async hasPendingOrderJobs(orderId: string): Promise<boolean> {
    if (!this.queue) {
      return false;
    }

    const activeStates = new Set(['delayed', 'waiting', 'active', 'prioritized', 'waiting-children']);
    for (const step of ESCALATION_STEPS) {
      const job = await this.queue.getJob(escalationJobId(orderId, step));
      if (!job) {
        continue;
      }
      const state = await job.getState();
      if (activeStates.has(state)) {
        return true;
      }
    }
    return false;
  }

  async cancelOrderJobs(orderId: string): Promise<number> {
    if (!this.queue) {
      return 0;
    }

    let removedCount = 0;
    for (const step of ESCALATION_STEPS) {
      const jobId = escalationJobId(orderId, step);
      const job = await this.queue.getJob(jobId);
      if (job) {
        try {
          await job.remove();
          removedCount += 1;
        } catch (error) {
          appLogger.warn(
            {
              orderId,
              jobId,
              err: error instanceof Error ? error.message : 'Failed to remove BullMQ job',
            },
            'Could not remove escalation job (may already be active or completed)',
          );
        }
      }
    }
    return removedCount;
  }

  registerProcessor(processor: EscalationJobProcessor): void {
    if (this.disabled || !this.connection || this.worker) {
      return;
    }

    this.worker = new Worker(
      ORDER_ALERTS_QUEUE_NAME,
      async (job: Job) => {
        await processor(job.data);
      },
      {
        connection: this.connection,
        concurrency: 10,
      },
    );

    this.worker.on('failed', (job, err) => {
      appLogger.error(
        {
          jobId: job?.id,
          err: err.message,
        },
        'Order escalation job failed',
      );
    });
    this.worker.on('error', (err) => {
      appLogger.error({ err: err.message }, 'Order alerts BullMQ worker error');
    });
  }

  async close(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
    if (this.queue) {
      await this.queue.close();
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.close();
  }
}
