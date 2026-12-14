import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@paramkirana/db';
import {
  AGENT_POLICY_BOUNDS,
  type AgentExecuteRequest,
  AgentExecuteRequestSchema,
  MUTATING_AGENT_TOOLS,
  READ_ONLY_AGENT_TOOLS,
  isForbiddenAgentTool,
} from '@paramkirana/shared';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { OwnerCatalogService } from '../owner-catalog/owner-catalog.service';
import { StoresService } from '../stores/stores.service';
import {
  applyStoreHoursUpdate,
  assertPriceWithinPolicy,
  computeAdjustedPricePaise,
  computeRequestFingerprint,
} from './agent-policy.util';
import { AGENT_RATE_LIMITER, type AgentRateLimiter } from './agent-rate-limiter';

export interface AgentConfigResponse {
  enabled: boolean;
  readOnlyTools?: readonly string[];
  mutatingTools?: readonly string[];
  policyBounds?: typeof AGENT_POLICY_BOUNDS;
  modelManifest?: unknown[];
}

export interface AgentExecuteResponse {
  executed: true;
  replayed: boolean;
  agentActionId: string;
  toolName: AgentExecuteRequest['toolName'];
  auditLogId: string;
  result: unknown;
}

interface RawExecuteEnvelope {
  toolName?: unknown;
  confirmedByOwner?: unknown;
  arguments?: unknown;
}

type ToolRequest<T extends AgentExecuteRequest['toolName']> = Extract<
  AgentExecuteRequest,
  { toolName: T }
>;

interface ExecutionContext {
  storeId: string;
  actorUserId: string;
  fingerprint: string;
}

interface ToolOutcome {
  auditLogId: string;
  result: Prisma.InputJsonObject;
}

interface StoredAuditRow {
  id: string;
  storeId: string | null;
  toolName: string | null;
  afterJson: Prisma.JsonValue;
}

/** Stored next to the tool result in AuditLog.afterJson; stripped before returning results. */
const FINGERPRINT_KEY = 'requestFingerprint';

@Injectable()
export class AgentGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagResolverService,
    @Inject(AGENT_RATE_LIMITER) private readonly rateLimiter: AgentRateLimiter,
    private readonly catalog: OwnerCatalogService,
    private readonly stores: StoresService,
  ) {}

  private async loadAuthorizedStoreContext(user: AccessTokenPayload): Promise<{
    storeId: string;
    city: string;
  }> {
    // The assistant acts only on behalf of the store owner (Spec 04 Layer 3.1).
    if (user.role !== 'OWNER') {
      throw new ForbiddenException({
        code: 'OWNER_ROLE_REQUIRED',
        message: 'Only the store owner can use the AI assistant.',
      });
    }
    if (!user.storeId) {
      throw new ForbiddenException({
        code: 'NO_STORE_ASSOCIATED',
        message: 'No store is associated with this owner account',
      });
    }
    const storeId = user.storeId;

    const store = await this.prisma.withStore(storeId, (tx) =>
      tx.store.findUnique({
        where: { id: storeId },
        select: { id: true, city: true, ownerUserId: true },
      }),
    );

    if (!store) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found',
      });
    }

    if (store.ownerUserId !== user.sub) {
      throw new ForbiddenException({
        code: 'STORE_ACCESS_DENIED',
        message: 'You do not have access to this store',
      });
    }

    return { storeId: store.id, city: store.city };
  }

  async getAgentConfig(user: AccessTokenPayload): Promise<AgentConfigResponse> {
    const { storeId, city } = await this.loadAuthorizedStoreContext(user);
    const enabled = await this.featureFlags.resolveBooleanFlag(
      'ai_assistant_enabled',
      storeId,
      city,
      false,
    );

    if (!enabled) {
      return { enabled: false };
    }

    return {
      enabled: true,
      readOnlyTools: [...READ_ONLY_AGENT_TOOLS],
      mutatingTools: [...MUTATING_AGENT_TOOLS],
      policyBounds: { ...AGENT_POLICY_BOUNDS },
      modelManifest: [],
    };
  }

  async executeTool(user: AccessTokenPayload, rawBody: unknown): Promise<AgentExecuteResponse> {
    const { storeId, city } = await this.loadAuthorizedStoreContext(user);

    // Layer 1: Server-side kill switch (never bypassable)
    const enabled = await this.featureFlags.resolveBooleanFlag(
      'ai_assistant_enabled',
      storeId,
      city,
      false,
    );
    if (!enabled) {
      throw new ForbiddenException({
        code: 'FEATURE_DISABLED',
        featureFlag: 'ai_assistant_enabled',
        message: 'The AI assistant is currently disabled for this store.',
      });
    }

    // Layer 2: Explicit pre-checks for forbidden tools, confirmation flag, and policy bounds
    const parsed = this.validateAndClassifyRequest(rawBody);
    const fingerprint = computeRequestFingerprint(parsed);

    // Layer 3: Idempotency replay check before consuming rate-limit quota
    const existingAudit = await this.findAuditByActionId(storeId, parsed.agentActionId);
    if (existingAudit) {
      return this.replayOrReject(existingAudit, storeId, parsed, fingerprint);
    }

    // Layer 4: Per-store mutation rate limit (30 / 5 min via Valkey)
    await this.rateLimiter.consume(storeId);

    // Layer 5: Tenant-scoped RLS execution via domain services + AuditLog in one transaction
    const ctx: ExecutionContext = { storeId, actorUserId: user.sub, fingerprint };
    try {
      const outcome = await this.prisma.withStore(storeId, async (tx) => {
        switch (parsed.toolName) {
          case 'update_item_price':
            return this.execUpdateItemPrice(tx, ctx, parsed);
          case 'toggle_item_stock':
            return this.execToggleItemStock(tx, ctx, parsed);
          case 'bulk_adjust_category_price':
            return this.execBulkAdjustCategoryPrice(tx, ctx, parsed);
          case 'add_item_from_master':
            return this.execAddItemFromMaster(tx, ctx, parsed);
          case 'update_loose_item_price':
            return this.execUpdateLooseItemPrice(tx, ctx, parsed);
          case 'update_store_hours':
            return this.execUpdateStoreHours(tx, ctx, parsed);
          case 'toggle_store_open_status':
            return this.execToggleStoreOpenStatus(tx, ctx, parsed);
        }
      });

      appLogger.info(
        {
          event: 'agent_tool_executed',
          storeId,
          toolName: parsed.toolName,
          agentActionId: parsed.agentActionId,
          auditLogId: outcome.auditLogId,
        },
        'Executed owner-confirmed AI agent tool',
      );

      return {
        executed: true,
        replayed: false,
        agentActionId: parsed.agentActionId,
        toolName: parsed.toolName,
        auditLogId: outcome.auditLogId,
        result: outcome.result,
      };
    } catch (error) {
      if (!(error instanceof AgentActionIdConflictError) && !isAgentActionIdUniqueViolation(error)) {
        throw error;
      }
      // A concurrent retry with the same agentActionId committed first. Our transaction
      // rolled back, so replay the winner if it belongs to this store and request.
      const racedAudit = await this.findAuditByActionId(storeId, parsed.agentActionId);
      if (racedAudit) {
        return this.replayOrReject(racedAudit, storeId, parsed, fingerprint);
      }
      // Row exists but RLS hides it: the id was used by another store.
      throw agentActionIdReused();
    }
  }

  private async findAuditByActionId(
    storeId: string,
    agentActionId: string,
  ): Promise<StoredAuditRow | null> {
    return this.prisma.withStore(storeId, (tx) =>
      tx.auditLog.findUnique({
        where: { agentActionId },
        select: { id: true, storeId: true, toolName: true, afterJson: true },
      }),
    );
  }

  private replayOrReject(
    audit: StoredAuditRow,
    storeId: string,
    req: AgentExecuteRequest,
    fingerprint: string,
  ): AgentExecuteResponse {
    const { storedFingerprint, result } = splitStoredAfterJson(audit.afterJson);
    if (
      audit.storeId !== storeId ||
      audit.toolName !== req.toolName ||
      storedFingerprint !== fingerprint
    ) {
      throw agentActionIdReused();
    }

    return {
      executed: true,
      replayed: true,
      agentActionId: req.agentActionId,
      toolName: req.toolName,
      auditLogId: audit.id,
      result,
    };
  }

  private validateAndClassifyRequest(rawBody: unknown): AgentExecuteRequest {
    if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Request body must be a JSON object.',
      });
    }

    const envelope = rawBody as RawExecuteEnvelope;
    const rawToolName = envelope.toolName;

    if (typeof rawToolName !== 'string' || rawToolName.trim().length === 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'toolName is required.',
      });
    }

    if (isForbiddenAgentTool(rawToolName)) {
      throw new ForbiddenException({
        code: 'TOOL_FORBIDDEN',
        toolName: rawToolName,
        message: `Tool '${rawToolName}' is permanently forbidden by platform security policy.`,
      });
    }

    if (!(MUTATING_AGENT_TOOLS as readonly string[]).includes(rawToolName)) {
      throw new ForbiddenException({
        code: 'TOOL_NOT_ALLOWED',
        toolName: rawToolName,
        message: `Tool '${rawToolName}' is not in the allowlisted mutating tools registry.`,
      });
    }

    if (envelope.confirmedByOwner !== true) {
      throw new BadRequestException({
        code: 'OWNER_CONFIRMATION_REQUIRED',
        message: 'Mutating agent actions require explicit confirmedByOwner: true.',
      });
    }

    // These checks run before Zod so policy violations return the specific 422 codes
    // required by Spec 04 instead of a generic 400 schema error.
    const rawArgs =
      envelope.arguments && typeof envelope.arguments === 'object' && !Array.isArray(envelope.arguments)
        ? (envelope.arguments as Record<string, unknown>)
        : undefined;

    if (rawArgs) {
      if (
        rawToolName === 'toggle_item_stock' &&
        Array.isArray(rawArgs['storeProductIds']) &&
        rawArgs['storeProductIds'].length > AGENT_POLICY_BOUNDS.maxBulkItemsPerAction
      ) {
        throw new UnprocessableEntityException({
          code: 'BLAST_RADIUS_EXCEEDED',
          maxAllowed: AGENT_POLICY_BOUNDS.maxBulkItemsPerAction,
          requested: rawArgs['storeProductIds'].length,
          message: `Bulk stock toggle cannot affect more than ${AGENT_POLICY_BOUNDS.maxBulkItemsPerAction} items per action.`,
        });
      }

      if (
        rawToolName === 'bulk_adjust_category_price' &&
        typeof rawArgs['maxItems'] === 'number' &&
        rawArgs['maxItems'] > AGENT_POLICY_BOUNDS.maxBulkItemsPerAction
      ) {
        throw new UnprocessableEntityException({
          code: 'BLAST_RADIUS_EXCEEDED',
          maxAllowed: AGENT_POLICY_BOUNDS.maxBulkItemsPerAction,
          requested: rawArgs['maxItems'],
          message: `Bulk category price adjustment cannot exceed ${AGENT_POLICY_BOUNDS.maxBulkItemsPerAction} items per action.`,
        });
      }

      const numericPriceField =
        rawToolName === 'update_item_price'
          ? rawArgs['newPricePaise']
          : rawToolName === 'add_item_from_master'
            ? rawArgs['pricePaise']
            : rawToolName === 'update_loose_item_price'
              ? rawArgs['pricePerBaseUnitPaise']
              : undefined;

      if (typeof numericPriceField === 'number' && numericPriceField <= 0) {
        throw new UnprocessableEntityException({
          code: 'INVALID_PRICE',
          proposedPricePaise: numericPriceField,
          message: 'Price must be greater than 0 paise.',
        });
      }
    }

    const parsed = AgentExecuteRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid agent tool request payload.',
        details: parsed.error.flatten().fieldErrors,
      });
    }

    return parsed.data;
  }

  private async writeAgentAudit(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: AgentExecuteRequest,
    entry: {
      action: string;
      entityType: string;
      entityId: string;
      beforeJson: Prisma.InputJsonObject | null;
      result: Prisma.InputJsonObject;
    },
  ): Promise<ToolOutcome> {
    try {
      const audit = await tx.auditLog.create({
        data: {
          storeId: ctx.storeId,
          actorUserId: ctx.actorUserId,
          actorType: 'OWNER_AGENT_ASSISTED',
          action: entry.action,
          toolName: req.toolName,
          agentActionId: req.agentActionId,
          entityType: entry.entityType,
          entityId: entry.entityId,
          beforeJson: entry.beforeJson ?? Prisma.JsonNull,
          afterJson: { ...entry.result, [FINGERPRINT_KEY]: ctx.fingerprint },
        },
        select: { id: true },
      });
      return { auditLogId: audit.id, result: entry.result };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AgentActionIdConflictError();
      }
      throw error;
    }
  }

  private async execUpdateItemPrice(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'update_item_price'>,
  ): Promise<ToolOutcome> {
    const existing = await this.catalog.findStoreItemInTx(
      tx,
      ctx.storeId,
      req.arguments.storeProductId,
    );

    assertPriceWithinPolicy({
      itemId: existing.id,
      itemName: displayName(existing, 'Store Item'),
      currentPricePaise: existing.pricePaise,
      proposedPricePaise: req.arguments.newPricePaise,
      mrpPaise: existing.mrpPaise,
      highRiskOverride: req.highRiskOverride,
      highRiskThresholdPercent: AGENT_POLICY_BOUNDS.singleItemHighRiskDeltaPercent,
    });

    const updated = await this.catalog.applyStoreItemPatchInTx(tx, existing, {
      pricePaise: req.arguments.newPricePaise,
    });

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_UPDATE_ITEM_PRICE',
      entityType: 'StoreProduct',
      entityId: updated.id,
      beforeJson: {
        storeProductId: existing.id,
        pricePaise: existing.pricePaise,
        mrpPaise: existing.mrpPaise,
      },
      result: {
        storeProductId: updated.id,
        pricePaise: updated.pricePaise,
        mrpPaise: updated.mrpPaise,
      },
    });
  }

  private async execToggleItemStock(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'toggle_item_stock'>,
  ): Promise<ToolOutcome> {
    const uniqueIds = Array.from(new Set(req.arguments.storeProductIds));
    if (uniqueIds.length > AGENT_POLICY_BOUNDS.maxBulkItemsPerAction) {
      throw new UnprocessableEntityException({
        code: 'BLAST_RADIUS_EXCEEDED',
        maxAllowed: AGENT_POLICY_BOUNDS.maxBulkItemsPerAction,
        requested: uniqueIds.length,
        message: `Bulk stock toggle cannot affect more than ${AGENT_POLICY_BOUNDS.maxBulkItemsPerAction} items.`,
      });
    }

    const { before } = await this.catalog.setStockForItemsInTx(
      tx,
      ctx.storeId,
      uniqueIds,
      req.arguments.inStock,
    );

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_TOGGLE_ITEM_STOCK',
      entityType: 'StoreProduct',
      entityId: uniqueIds.length === 1 ? uniqueIds[0]! : ctx.storeId,
      beforeJson: {
        items: before.map((item) => ({ storeProductId: item.id, inStock: item.inStock })),
      },
      result: {
        inStock: req.arguments.inStock,
        updatedCount: before.length,
        storeProductIds: uniqueIds,
      },
    });
  }

  private async execBulkAdjustCategoryPrice(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'bulk_adjust_category_price'>,
  ): Promise<ToolOutcome> {
    const cap = Math.min(req.arguments.maxItems, AGENT_POLICY_BOUNDS.maxBulkItemsPerAction);
    const items = await this.catalog.listCategoryItemsInTx(
      tx,
      ctx.storeId,
      req.arguments.categoryId,
      cap + 1,
    );

    if (items.length === 0) {
      throw new NotFoundException({
        code: 'CATEGORY_ITEMS_NOT_FOUND',
        message: 'No items found in this category for your store.',
      });
    }

    if (items.length > cap) {
      throw new UnprocessableEntityException({
        code: 'BLAST_RADIUS_EXCEEDED',
        maxAllowed: cap,
        requested: items.length,
        message: `Category has more than ${cap} items; narrow the selection to stay within blast-radius limits.`,
      });
    }

    if (
      req.arguments.adjustmentType === 'PERCENT' &&
      Math.abs(req.arguments.delta) > AGENT_POLICY_BOUNDS.bulkHighRiskDeltaPercent &&
      !req.highRiskOverride
    ) {
      throw new UnprocessableEntityException({
        code: 'HIGH_RISK_CONFIRMATION_REQUIRED',
        deltaPercent: Math.abs(req.arguments.delta),
        thresholdPercent: AGENT_POLICY_BOUNDS.bulkHighRiskDeltaPercent,
        affectedItemCount: items.length,
        message: `Bulk price adjustment of ${Math.abs(req.arguments.delta)}% exceeds ${AGENT_POLICY_BOUNDS.bulkHighRiskDeltaPercent}% limit without highRiskOverride.`,
      });
    }

    const plannedUpdates = items.map((item) => {
      const nextPricePaise = computeAdjustedPricePaise(
        item.pricePaise,
        req.arguments.adjustmentType,
        req.arguments.delta,
      );
      assertPriceWithinPolicy({
        itemId: item.id,
        itemName: displayName(item, 'Store Item'),
        currentPricePaise: item.pricePaise,
        proposedPricePaise: nextPricePaise,
        mrpPaise: item.mrpPaise,
        highRiskOverride: req.highRiskOverride,
        highRiskThresholdPercent: AGENT_POLICY_BOUNDS.bulkHighRiskDeltaPercent,
      });
      return { item, nextPricePaise };
    });

    for (const { item, nextPricePaise } of plannedUpdates) {
      await this.catalog.applyStoreItemPatchInTx(tx, item, { pricePaise: nextPricePaise });
    }

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_BULK_ADJUST_CATEGORY_PRICE',
      entityType: 'MasterCategory',
      entityId: req.arguments.categoryId,
      beforeJson: {
        categoryId: req.arguments.categoryId,
        items: plannedUpdates.map(({ item }) => ({
          storeProductId: item.id,
          pricePaise: item.pricePaise,
        })),
      },
      result: {
        categoryId: req.arguments.categoryId,
        adjustmentType: req.arguments.adjustmentType,
        delta: req.arguments.delta,
        updatedCount: plannedUpdates.length,
        items: plannedUpdates.map(({ item, nextPricePaise }) => ({
          storeProductId: item.id,
          pricePaise: nextPricePaise,
        })),
      },
    });
  }

  private async execAddItemFromMaster(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'add_item_from_master'>,
  ): Promise<ToolOutcome> {
    const master = await this.catalog.loadAddableMasterProductInTx(
      tx,
      req.arguments.masterProductId,
    );

    const pricePaise = req.arguments.pricePaise ?? master.mrpPaise;
    assertPriceWithinPolicy({
      itemId: master.id,
      itemName: master.nameEn,
      proposedPricePaise: pricePaise,
      mrpPaise: master.mrpPaise,
      highRiskOverride: req.highRiskOverride,
    });

    const created = await this.catalog.createStoreItemFromMasterInTx(tx, ctx.storeId, master, {
      pricePaise,
      inStock: req.arguments.inStock,
    });

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_ADD_ITEM_FROM_MASTER',
      entityType: 'StoreProduct',
      entityId: created.id,
      beforeJson: null,
      result: {
        storeProductId: created.id,
        masterProductId: master.id,
        nameEn: master.nameEn,
        pricePaise: created.pricePaise,
        mrpPaise: created.mrpPaise,
        inStock: created.inStock,
      },
    });
  }

  private async execUpdateLooseItemPrice(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'update_loose_item_price'>,
  ): Promise<ToolOutcome> {
    const existing = await this.catalog.findStoreItemInTx(
      tx,
      ctx.storeId,
      req.arguments.storeProductId,
    );

    if (existing.unitType !== 'LOOSE_WEIGHT' && existing.unitType !== 'LOOSE_VOLUME') {
      throw new UnprocessableEntityException({
        code: 'NOT_A_LOOSE_ITEM',
        unitType: existing.unitType,
        message: 'update_loose_item_price can only be applied to loose weight/volume items.',
      });
    }

    assertPriceWithinPolicy({
      itemId: existing.id,
      itemName: displayName(existing, 'Loose Item'),
      currentPricePaise: existing.pricePaise,
      proposedPricePaise: req.arguments.pricePerBaseUnitPaise,
      mrpPaise: existing.mrpPaise,
      highRiskOverride: req.highRiskOverride,
      highRiskThresholdPercent: AGENT_POLICY_BOUNDS.singleItemHighRiskDeltaPercent,
    });

    const updated = await this.catalog.applyStoreItemPatchInTx(tx, existing, {
      pricePaise: req.arguments.pricePerBaseUnitPaise,
      ...(req.arguments.weightStepsGrams
        ? { weightStepsGrams: req.arguments.weightStepsGrams }
        : {}),
    });

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_UPDATE_LOOSE_ITEM_PRICE',
      entityType: 'StoreProduct',
      entityId: updated.id,
      beforeJson: {
        storeProductId: existing.id,
        pricePaise: existing.pricePaise,
        weightStepsGrams: existing.weightStepsGrams,
      },
      result: {
        storeProductId: updated.id,
        pricePaise: updated.pricePaise,
        weightStepsGrams: updated.weightStepsGrams,
      },
    });
  }

  private async execUpdateStoreHours(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'update_store_hours'>,
  ): Promise<ToolOutcome> {
    const store = await this.stores.findStoreInTx(tx, ctx.storeId);
    const { before, after } = applyStoreHoursUpdate(store.hoursJson, req.arguments);

    await this.stores.applyOperatingSettingsInTx(tx, ctx.storeId, { hoursJson: after });

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_UPDATE_STORE_HOURS',
      entityType: 'Store',
      entityId: ctx.storeId,
      beforeJson: { hoursJson: before },
      result: { hoursJson: after },
    });
  }

  private async execToggleStoreOpenStatus(
    tx: Prisma.TransactionClient,
    ctx: ExecutionContext,
    req: ToolRequest<'toggle_store_open_status'>,
  ): Promise<ToolOutcome> {
    const store = await this.stores.findStoreInTx(tx, ctx.storeId);
    const updated = await this.stores.applyOperatingSettingsInTx(tx, ctx.storeId, {
      isOpenNow: req.arguments.isOpenNow,
    });

    return this.writeAgentAudit(tx, ctx, req, {
      action: 'AGENT_TOGGLE_STORE_OPEN_STATUS',
      entityType: 'Store',
      entityId: ctx.storeId,
      beforeJson: { isOpenNow: store.isOpenNow },
      result: { isOpenNow: updated.isOpenNow },
    });
  }
}

function displayName(
  item: { customNameEn: string | null; masterProduct: { nameEn: string } | null },
  fallback: string,
): string {
  return item.masterProduct?.nameEn ?? item.customNameEn ?? fallback;
}

function agentActionIdReused(): ConflictException {
  return new ConflictException({
    code: 'AGENT_ACTION_ID_REUSED',
    message: 'This agentActionId was already used for a different request.',
  });
}

class AgentActionIdConflictError extends Error {
  constructor() {
    super('AGENT_ACTION_ID_CONFLICT');
  }
}

/** True only for a unique violation on AuditLog.agentActionId (not other unique keys). */
export function isAgentActionIdUniqueViolation(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target: unknown = error.meta?.['target'];
  if (target === undefined || target === null) {
    // Under PostgreSQL FORCE ROW LEVEL SECURITY, cross-tenant unique conflicts redact the target
    // columns (Prisma reports target as undefined), while still preserving modelName.
    return error.meta?.['modelName'] === 'AuditLog';
  }
  const targets = Array.isArray(target) ? target.map(String) : [String(target)];
  return targets.some((t) => t.includes('agent_action_id') || t.includes('agentActionId'));
}

function splitStoredAfterJson(afterJson: Prisma.JsonValue): {
  storedFingerprint: string | undefined;
  result: unknown;
} {
  if (afterJson === null || typeof afterJson !== 'object' || Array.isArray(afterJson)) {
    return { storedFingerprint: undefined, result: afterJson };
  }
  const { [FINGERPRINT_KEY]: stored, ...result } = afterJson;
  return {
    storedFingerprint: typeof stored === 'string' ? stored : undefined,
    result,
  };
}
