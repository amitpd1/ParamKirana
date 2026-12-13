import { describe, expect, it } from 'vitest';
import {
  AGENT_POLICY_BOUNDS,
  AgentExecuteRequestSchema,
  isForbiddenAgentTool,
} from './agent-tools.js';
import en from './i18n/en.json';
import kn from './i18n/kn.json';

describe('AI agent tool contracts & safety rules', () => {
  const validUuid = '11111111-1111-4111-8111-111111111111';
  const validItemUuid = '22222222-2222-4222-8222-222222222222';

  it('accepts a valid confirmed update_item_price action', () => {
    const parsed = AgentExecuteRequestSchema.safeParse({
      agentActionId: validUuid,
      confirmedByOwner: true,
      toolName: 'update_item_price',
      arguments: {
        storeProductId: validItemUuid,
        newPricePaise: 2800,
      },
    });
    expect(parsed.success).toBe(true);
  });

  it('limits loose weight steps to the 100..10000 g agent bound (Spec 04 Section 4.2)', () => {
    const build = (weightStepsGrams: number[]) =>
      AgentExecuteRequestSchema.safeParse({
        agentActionId: validUuid,
        confirmedByOwner: true,
        toolName: 'update_loose_item_price',
        arguments: { storeProductId: validItemUuid, pricePerBaseUnitPaise: 15000, weightStepsGrams },
      });

    expect(build([100, 500, 10_000]).success).toBe(true);
    expect(build([AGENT_POLICY_BOUNDS.looseWeightStepMinGrams - 1]).success).toBe(false);
    expect(build([AGENT_POLICY_BOUNDS.looseWeightStepMaxGrams + 1]).success).toBe(false);
  });

  it('rejects unconfirmed actions (Two-Phase Commit enforcement)', () => {
    const parsed = AgentExecuteRequestSchema.safeParse({
      agentActionId: validUuid,
      confirmedByOwner: false,
      toolName: 'update_item_price',
      arguments: {
        storeProductId: validItemUuid,
        newPricePaise: 2800,
      },
    });
    expect(parsed.success).toBe(false);
  });

  it('enforces bulk blast radius cap (<= 20 items)', () => {
    const tooManyIds = Array.from(
      { length: AGENT_POLICY_BOUNDS.maxBulkItemsPerAction + 1 },
      () => validItemUuid,
    );
    const parsed = AgentExecuteRequestSchema.safeParse({
      agentActionId: validUuid,
      confirmedByOwner: true,
      toolName: 'toggle_item_stock',
      arguments: {
        storeProductIds: tooManyIds,
        inStock: false,
      },
    });
    expect(parsed.success).toBe(false);
  });

  it('hard-blocks forbidden tools (UPI, auth, live orders, PII)', () => {
    expect(isForbiddenAgentTool('update_upi_id')).toBe(true);
    expect(isForbiddenAgentTool('accept_order')).toBe(true);
    expect(isForbiddenAgentTool('delete_store')).toBe(true);
    expect(isForbiddenAgentTool('export_customer_pii')).toBe(true);
    expect(isForbiddenAgentTool('update_item_price')).toBe(false);
  });

  it('keeps shared English and Kannada i18n keys in parity', () => {
    expect(Object.keys(kn).sort()).toEqual(Object.keys(en).sort());
  });
});
