import { EscalationConfigSchema } from '@paramkirana/shared';
import { z } from 'zod';

export type EscalationStep = 0 | 1 | 2 | 3 | 4;

export const ESCALATION_STEPS: readonly EscalationStep[] = [0, 1, 2, 3, 4] as const;

export const DEFAULT_ESCALATION_STEPS_SEC: readonly [number, number, number, number, number] = [
  0, 60, 120, 180, 300,
] as const;

export const ORDER_ALERTS_QUEUE_NAME = 'order-alerts';

export const EscalationJobPayloadSchema = z.object({
  orderId: z.string().uuid(),
  storeId: z.string().uuid(),
  orderNumber: z.string().min(1).max(64),
  totalPaise: z.number().int().nonnegative(),
  step: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});

export type EscalationJobPayload = z.infer<typeof EscalationJobPayloadSchema>;

/**
 * Deterministic BullMQ job ID so duplicate order events cannot double-enqueue
 * and accept/reject can cancel all pending escalation steps cleanly.
 */
export function escalationJobId(orderId: string, step: EscalationStep): string {
  return `escalation:${orderId}:step-${step}`;
}

/**
 * Parses `FeatureFlag("order_escalation_config")` into a validated 5-step delay tuple (seconds).
 * Accepts either `{ stepsSec: [0, 60, 120, 180, 300] }` or a raw 5-tuple, falling back safely.
 */
export function parseEscalationStepsSec(
  rawFlagValue: unknown,
): readonly [number, number, number, number, number] {
  const candidate = Array.isArray(rawFlagValue) ? { stepsSec: rawFlagValue } : rawFlagValue;
  const parsed = EscalationConfigSchema.safeParse(candidate);
  if (!parsed.success) {
    return DEFAULT_ESCALATION_STEPS_SEC;
  }
  return parsed.data.stepsSec;
}
