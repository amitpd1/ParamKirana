import { z } from 'zod';

/**
 * Versioned AI-Native On-Device Agent Tool Contracts (Spec 04).
 * Shared between Owner Flutter App and NestJS agent-gateway.
 */

export const AGENT_POLICY_BOUNDS = {
  maxBulkItemsPerAction: 20,
  singleItemHighRiskDeltaPercent: 50,
  bulkHighRiskDeltaPercent: 30,
  maxMutationsPerFiveMin: 30,
  looseWeightStepMinGrams: 100,
  looseWeightStepMaxGrams: 10_000,
} as const;

export const READ_ONLY_AGENT_TOOLS = [
  'search_store_items',
  'search_master_catalog',
  'list_out_of_stock_items',
  'get_store_hours',
  'get_daily_summary',
] as const;

export const MUTATING_AGENT_TOOLS = [
  'update_item_price',
  'toggle_item_stock',
  'bulk_adjust_category_price',
  'add_item_from_master',
  'update_loose_item_price',
  'update_store_hours',
  'toggle_store_open_status',
] as const;

/**
 * Permanently forbidden actions — NEVER exposed to the AI agent.
 */
export const FORBIDDEN_AGENT_TOOLS = [
  'update_upi_id',
  'update_payout_details',
  'change_owner_phone',
  'manage_staff_roles',
  'delete_store',
  'suspend_store',
  'accept_order',
  'reject_order',
  'edit_order_items',
  'export_customer_pii',
] as const;

export type ReadOnlyAgentTool = (typeof READ_ONLY_AGENT_TOOLS)[number];
export type MutatingAgentTool = (typeof MUTATING_AGENT_TOOLS)[number];

export const UpdateItemPriceArgsSchema = z.object({
  storeProductId: z.string().uuid(),
  newPricePaise: z.number().int().positive().max(100_000_000),
});

export const ToggleItemStockArgsSchema = z.object({
  storeProductIds: z
    .array(z.string().uuid())
    .min(1)
    .max(AGENT_POLICY_BOUNDS.maxBulkItemsPerAction),
  inStock: z.boolean(),
});

export const BulkAdjustCategoryPriceArgsSchema = z.object({
  categoryId: z.string().uuid(),
  adjustmentType: z.enum(['PERCENT', 'FLAT_PAISE']),
  delta: z.number().finite(),
  maxItems: z.number().int().min(1).max(AGENT_POLICY_BOUNDS.maxBulkItemsPerAction).default(20),
});

export const AddItemFromMasterArgsSchema = z.object({
  masterProductId: z.string().uuid(),
  pricePaise: z.number().int().positive().max(100_000_000).optional(),
  inStock: z.boolean().default(true),
});

export const UpdateLooseItemPriceArgsSchema = z.object({
  storeProductId: z.string().uuid(),
  pricePerBaseUnitPaise: z.number().int().positive().max(100_000_000),
  weightStepsGrams: z
    .array(
      z
        .number()
        .int()
        .min(AGENT_POLICY_BOUNDS.looseWeightStepMinGrams)
        .max(AGENT_POLICY_BOUNDS.looseWeightStepMaxGrams),
    )
    .min(1)
    .max(6)
    .optional(),
});

const HH_MM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const UpdateStoreHoursArgsSchema = z.object({
  dayOfWeek: z.union([z.number().int().min(0).max(6), z.literal('ALL')]),
  openTime: z.string().regex(HH_MM_REGEX, 'Expected HH:MM in 24h format'),
  closeTime: z.string().regex(HH_MM_REGEX, 'Expected HH:MM in 24h format'),
  isClosed: z.boolean().default(false),
});

export const ToggleStoreOpenStatusArgsSchema = z.object({
  isOpenNow: z.boolean(),
});

export const AgentToolCallSchema = z.discriminatedUnion('toolName', [
  z.object({
    toolName: z.literal('update_item_price'),
    arguments: UpdateItemPriceArgsSchema,
  }),
  z.object({
    toolName: z.literal('toggle_item_stock'),
    arguments: ToggleItemStockArgsSchema,
  }),
  z.object({
    toolName: z.literal('bulk_adjust_category_price'),
    arguments: BulkAdjustCategoryPriceArgsSchema,
  }),
  z.object({
    toolName: z.literal('add_item_from_master'),
    arguments: AddItemFromMasterArgsSchema,
  }),
  z.object({
    toolName: z.literal('update_loose_item_price'),
    arguments: UpdateLooseItemPriceArgsSchema,
  }),
  z.object({
    toolName: z.literal('update_store_hours'),
    arguments: UpdateStoreHoursArgsSchema,
  }),
  z.object({
    toolName: z.literal('toggle_store_open_status'),
    arguments: ToggleStoreOpenStatusArgsSchema,
  }),
]);

export const AgentExecuteRequestSchema = z
  .object({
    agentActionId: z.string().uuid(),
    confirmedByOwner: z.literal(true),
    highRiskOverride: z.boolean().optional().default(false),
  })
  .and(AgentToolCallSchema);

export type AgentExecuteRequest = z.infer<typeof AgentExecuteRequestSchema>;

export function isForbiddenAgentTool(toolName: string): boolean {
  return (FORBIDDEN_AGENT_TOOLS as readonly string[]).includes(toolName);
}
