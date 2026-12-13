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
  RestrictedItemError,
  assertNotRestrictedItem,
  isForbiddenAgentTool,
} from '@paramkirana/shared';
import { type AccessTokenPayload } from '../../common/auth/jwt.service';
import { FeatureFlagResolverService } from '../../common/feature-flag-resolver.service';
import { appLogger } from '../../common/logger';
import { PrismaService } from '../../common/prisma.service';
import { resolveWeightStepsForUnitType } from '../owner-catalog/catalog-pricing.util';
import {
  applyStoreHoursUpdate,
  assertPriceWithinPolicy,
  computeAdjustedPricePaise,
  normalizeLooseWeightSteps,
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

@Injectable()
export class AgentGatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly featureFlags: FeatureFlagResolverService,
    @Inject(AGENT_RATE_LIMITER) private readonly rateLimiter: AgentRateLimiter,
  ) {}

  private requireStoreId(user: AccessTokenPayload): string {
    if (!user.storeId) {
      throw new ForbiddenException({
        code: 'NO_STORE_ASSOCIATED',
        message: 'No store is associated with this owner account',
      });
    }
    return user.storeId;
  }

  private async loadAuthorizedStoreContext(user: AccessTokenPayload): Promise<{
    storeId: string;
    city: string;
  }> {
    const storeId = this.requireStoreId(user);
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

    if (user.role === 'OWNER' && store.ownerUserId !== user.sub) {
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

    // Layer 3: Idempotency replay check before consuming rate-limit quota
    const existingAudit = await this.prisma.withStore(storeId, (tx) =>
      tx.auditLog.findUnique({
        where: { agentActionId: parsed.agentActionId },
        select: {
          id: true,
          storeId: true,
          toolName: true,
          afterJson: true,
        },
      }),
    );

    if (existingAudit) {
      if (existingAudit.storeId !== storeId) {
        throw new ConflictException({
          code: 'AGENT_ACTION_ID_CONFLICT',
          message: 'agentActionId is already in use.',
        });
      }
      return {
        executed: true,
        replayed: true,
        agentActionId: parsed.agentActionId,
        toolName: parsed.toolName,
        auditLogId: existingAudit.id,
        result: existingAudit.afterJson,
      };
    }

    // Layer 4: Per-store mutation rate limit (30 / 5 min via Valkey)
    await this.rateLimiter.consume(storeId);

    // Layer 5: Tenant-scoped RLS execution + business guardrails + AuditLog in one transaction
    try {
      const outcome = await this.prisma.withStore(storeId, async (tx) => {
        switch (parsed.toolName) {
          case 'update_item_price':
            return this.execUpdateItemPrice(tx, storeId, user.sub, parsed);
          case 'toggle_item_stock':
            return this.execToggleItemStock(tx, storeId, user.sub, parsed);
          case 'bulk_adjust_category_price':
            return this.execBulkAdjustCategoryPrice(tx, storeId, user.sub, parsed);
          case 'add_item_from_master':
            return this.execAddItemFromMaster(tx, storeId, user.sub, parsed);
          case 'update_loose_item_price':
            return this.execUpdateLooseItemPrice(tx, storeId, user.sub, parsed);
          case 'update_store_hours':
            return this.execUpdateStoreHours(tx, storeId, user.sub, parsed);
          case 'toggle_store_open_status':
            return this.execToggleStoreOpenStatus(tx, storeId, user.sub, parsed);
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
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const racedAudit = await this.prisma.withStore(storeId, (tx) =>
          tx.auditLog.findUnique({
            where: { agentActionId: parsed.agentActionId },
            select: { id: true, storeId: true, afterJson: true },
          }),
        );
        if (racedAudit && racedAudit.storeId === storeId) {
          return {
            executed: true,
            replayed: true,
            agentActionId: parsed.agentActionId,
            toolName: parsed.toolName,
            auditLogId: racedAudit.id,
            result: racedAudit.afterJson,
          };
        }
        throw new ConflictException({
          code: 'AGENT_ACTION_ID_CONFLICT',
          message: 'agentActionId is already in use.',
        });
      }
      throw error;
    }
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

  private async execUpdateItemPrice(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'update_item_price' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const existing = await tx.storeProduct.findFirst({
      where: { id: req.arguments.storeProductId, storeId },
      include: { masterProduct: { select: { nameEn: true } } },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'ITEM_NOT_FOUND',
        message: 'Store product not found in your catalog.',
      });
    }

    const itemName = existing.masterProduct?.nameEn ?? existing.customNameEn ?? 'Store Item';
    assertPriceWithinPolicy({
      itemId: existing.id,
      itemName,
      currentPricePaise: existing.pricePaise,
      proposedPricePaise: req.arguments.newPricePaise,
      mrpPaise: existing.mrpPaise,
      highRiskOverride: req.highRiskOverride,
      highRiskThresholdPercent: AGENT_POLICY_BOUNDS.singleItemHighRiskDeltaPercent,
    });

    const updated = await tx.storeProduct.update({
      where: { id: existing.id },
      data: { pricePaise: req.arguments.newPricePaise },
    });

    const beforeJson = {
      storeProductId: existing.id,
      pricePaise: existing.pricePaise,
      mrpPaise: existing.mrpPaise,
    };
    const afterJson = {
      storeProductId: updated.id,
      pricePaise: updated.pricePaise,
      mrpPaise: updated.mrpPaise,
    };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_UPDATE_ITEM_PRICE',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'StoreProduct',
        entityId: updated.id,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }

  private async execToggleItemStock(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'toggle_item_stock' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const uniqueIds = Array.from(new Set(req.arguments.storeProductIds));
    if (uniqueIds.length > AGENT_POLICY_BOUNDS.maxBulkItemsPerAction) {
      throw new UnprocessableEntityException({
        code: 'BLAST_RADIUS_EXCEEDED',
        maxAllowed: AGENT_POLICY_BOUNDS.maxBulkItemsPerAction,
        requested: uniqueIds.length,
        message: `Bulk stock toggle cannot affect more than ${AGENT_POLICY_BOUNDS.maxBulkItemsPerAction} items.`,
      });
    }

    const items = await tx.storeProduct.findMany({
      where: { id: { in: uniqueIds }, storeId },
      select: { id: true, inStock: true },
    });

    if (items.length !== uniqueIds.length) {
      throw new NotFoundException({
        code: 'ITEM_NOT_FOUND',
        message: 'One or more store products were not found in your catalog.',
      });
    }

    await tx.storeProduct.updateMany({
      where: { id: { in: uniqueIds }, storeId },
      data: { inStock: req.arguments.inStock },
    });

    const beforeJson = {
      items: items.map((item) => ({ storeProductId: item.id, inStock: item.inStock })),
    };
    const afterJson = {
      inStock: req.arguments.inStock,
      updatedCount: items.length,
      storeProductIds: uniqueIds,
    };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_TOGGLE_ITEM_STOCK',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'StoreProduct',
        entityId: uniqueIds.length === 1 ? uniqueIds[0]! : storeId,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }

  private async execBulkAdjustCategoryPrice(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'bulk_adjust_category_price' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const cap = Math.min(req.arguments.maxItems, AGENT_POLICY_BOUNDS.maxBulkItemsPerAction);
    const items = await tx.storeProduct.findMany({
      where: { storeId, categoryId: req.arguments.categoryId },
      include: { masterProduct: { select: { nameEn: true } } },
      orderBy: { id: 'asc' },
      take: cap + 1,
    });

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

    const plannedUpdates: Array<{
      id: string;
      previousPricePaise: number;
      nextPricePaise: number;
    }> = [];

    for (const item of items) {
      const nextPricePaise = computeAdjustedPricePaise(
        item.pricePaise,
        req.arguments.adjustmentType,
        req.arguments.delta,
      );
      const itemName = item.masterProduct?.nameEn ?? item.customNameEn ?? 'Store Item';
      assertPriceWithinPolicy({
        itemId: item.id,
        itemName,
        currentPricePaise: item.pricePaise,
        proposedPricePaise: nextPricePaise,
        mrpPaise: item.mrpPaise,
        highRiskOverride: req.highRiskOverride,
        highRiskThresholdPercent: AGENT_POLICY_BOUNDS.bulkHighRiskDeltaPercent,
      });

      plannedUpdates.push({
        id: item.id,
        previousPricePaise: item.pricePaise,
        nextPricePaise,
      });
    }

    for (const patch of plannedUpdates) {
      await tx.storeProduct.update({
        where: { id: patch.id },
        data: { pricePaise: patch.nextPricePaise },
      });
    }

    const beforeJson = {
      categoryId: req.arguments.categoryId,
      items: plannedUpdates.map((u) => ({
        storeProductId: u.id,
        pricePaise: u.previousPricePaise,
      })),
    };
    const afterJson = {
      categoryId: req.arguments.categoryId,
      adjustmentType: req.arguments.adjustmentType,
      delta: req.arguments.delta,
      updatedCount: plannedUpdates.length,
      items: plannedUpdates.map((u) => ({
        storeProductId: u.id,
        pricePaise: u.nextPricePaise,
      })),
    };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_BULK_ADJUST_CATEGORY_PRICE',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'MasterCategory',
        entityId: req.arguments.categoryId,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }

  private async execAddItemFromMaster(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'add_item_from_master' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const master = await tx.masterProduct.findUnique({
      where: { id: req.arguments.masterProductId },
      include: {
        category: { select: { id: true, slug: true, isRestricted: true } },
      },
    });

    if (!master || master.status !== 'ACTIVE') {
      throw new NotFoundException({
        code: 'MASTER_PRODUCT_NOT_FOUND',
        message: 'Master product does not exist or is inactive.',
      });
    }

    if (master.isRestricted || master.category.isRestricted) {
      throw new UnprocessableEntityException({
        code: 'RESTRICTED_ITEM_BLOCKED',
        message: `Product '${master.nameEn}' is blocked by platform policy.`,
      });
    }

    try {
      assertNotRestrictedItem({
        name: master.nameEn,
        categorySlug: master.category.slug,
        tags: master.synonyms,
      });
    } catch (err) {
      if (err instanceof RestrictedItemError) {
        throw new UnprocessableEntityException({
          code: err.code,
          message: err.message,
        });
      }
      throw err;
    }

    const pricePaise = req.arguments.pricePaise ?? master.mrpPaise;
    assertPriceWithinPolicy({
      itemId: master.id,
      itemName: master.nameEn,
      proposedPricePaise: pricePaise,
      mrpPaise: master.mrpPaise,
      highRiskOverride: req.highRiskOverride,
    });

    const existing = await tx.storeProduct.findFirst({
      where: { storeId, masterProductId: master.id },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'ITEM_ALREADY_IN_CATALOG',
        storeProductId: existing.id,
        message: `Product '${master.nameEn}' is already in your store catalog.`,
      });
    }

    const created = await tx.storeProduct.create({
      data: {
        storeId,
        masterProductId: master.id,
        categoryId: master.categoryId,
        pricePaise,
        mrpPaise: master.mrpPaise,
        unitType: master.unitType,
        weightStepsGrams: resolveWeightStepsForUnitType(master.unitType),
        inStock: req.arguments.inStock,
        reviewStatus: 'APPROVED',
      },
    });

    const afterJson = {
      storeProductId: created.id,
      masterProductId: master.id,
      nameEn: master.nameEn,
      pricePaise: created.pricePaise,
      mrpPaise: created.mrpPaise,
      inStock: created.inStock,
    };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_ADD_ITEM_FROM_MASTER',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'StoreProduct',
        entityId: created.id,
        beforeJson: Prisma.JsonNull,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }

  private async execUpdateLooseItemPrice(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'update_loose_item_price' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const existing = await tx.storeProduct.findFirst({
      where: { id: req.arguments.storeProductId, storeId },
      include: { masterProduct: { select: { nameEn: true } } },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'ITEM_NOT_FOUND',
        message: 'Store product not found in your catalog.',
      });
    }

    if (existing.unitType !== 'LOOSE_WEIGHT' && existing.unitType !== 'LOOSE_VOLUME') {
      throw new UnprocessableEntityException({
        code: 'NOT_A_LOOSE_ITEM',
        unitType: existing.unitType,
        message: 'update_loose_item_price can only be applied to loose weight/volume items.',
      });
    }

    const itemName = existing.masterProduct?.nameEn ?? existing.customNameEn ?? 'Loose Item';
    assertPriceWithinPolicy({
      itemId: existing.id,
      itemName,
      currentPricePaise: existing.pricePaise,
      proposedPricePaise: req.arguments.pricePerBaseUnitPaise,
      mrpPaise: existing.mrpPaise,
      highRiskOverride: req.highRiskOverride,
      highRiskThresholdPercent: AGENT_POLICY_BOUNDS.singleItemHighRiskDeltaPercent,
    });

    const nextWeightSteps = req.arguments.weightStepsGrams
      ? normalizeLooseWeightSteps(req.arguments.weightStepsGrams)
      : existing.weightStepsGrams;

    const updated = await tx.storeProduct.update({
      where: { id: existing.id },
      data: {
        pricePaise: req.arguments.pricePerBaseUnitPaise,
        weightStepsGrams: nextWeightSteps,
      },
    });

    const beforeJson = {
      storeProductId: existing.id,
      pricePaise: existing.pricePaise,
      weightStepsGrams: existing.weightStepsGrams,
    };
    const afterJson = {
      storeProductId: updated.id,
      pricePaise: updated.pricePaise,
      weightStepsGrams: updated.weightStepsGrams,
    };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_UPDATE_LOOSE_ITEM_PRICE',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'StoreProduct',
        entityId: updated.id,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }

  private async execUpdateStoreHours(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'update_store_hours' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: { id: true, hoursJson: true },
    });

    if (!store) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const { before, after } = applyStoreHoursUpdate(store.hoursJson, req.arguments);

    await tx.store.update({
      where: { id: storeId },
      data: { hoursJson: after as unknown as Prisma.InputJsonValue },
    });

    const beforeJson = { hoursJson: before } as unknown as Prisma.InputJsonValue;
    const afterJson = { hoursJson: after } as unknown as Prisma.InputJsonValue;

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_UPDATE_STORE_HOURS',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'Store',
        entityId: storeId,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: { hoursJson: after } };
  }

  private async execToggleStoreOpenStatus(
    tx: Prisma.TransactionClient,
    storeId: string,
    actorUserId: string,
    req: Extract<AgentExecuteRequest, { toolName: 'toggle_store_open_status' }>,
  ): Promise<{ auditLogId: string; result: unknown }> {
    const store = await tx.store.findUnique({
      where: { id: storeId },
      select: { id: true, isOpenNow: true },
    });

    if (!store) {
      throw new NotFoundException({
        code: 'STORE_NOT_FOUND',
        message: 'Store not found.',
      });
    }

    const updated = await tx.store.update({
      where: { id: storeId },
      data: { isOpenNow: req.arguments.isOpenNow },
    });

    const beforeJson = { isOpenNow: store.isOpenNow };
    const afterJson = { isOpenNow: updated.isOpenNow };

    const audit = await tx.auditLog.create({
      data: {
        storeId,
        actorUserId,
        actorType: 'OWNER_AGENT_ASSISTED',
        action: 'AGENT_TOGGLE_STORE_OPEN_STATUS',
        toolName: req.toolName,
        agentActionId: req.agentActionId,
        entityType: 'Store',
        entityId: storeId,
        beforeJson,
        afterJson,
      },
    });

    return { auditLogId: audit.id, result: afterJson };
  }
}
