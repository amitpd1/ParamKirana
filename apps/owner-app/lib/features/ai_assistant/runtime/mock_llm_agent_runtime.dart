import 'dart:convert';

import 'agent_runtime_interfaces.dart';
import 'agent_runtime_models.dart';
import 'tier0_rule_agent_runtime.dart';

/// Deterministic mock implementation of [OnDeviceLlmEngine] for tests and MVP simulation.
///
/// Allows testing the full LLM structured-JSON -> allowlist/grounding validator ->
/// Two-Phase Commit proposal pipeline without bundling any model weights.
class MockOnDeviceLlmEngine implements OnDeviceLlmEngine {
  MockOnDeviceLlmEngine({
    String Function(String userPrompt)? responseBuilder,
    this.shouldThrowOnGenerate = false,
  }) : _responseBuilder = responseBuilder;

  final String Function(String userPrompt)? _responseBuilder;
  final bool shouldThrowOnGenerate;

  String? _loadedModelId;
  int generateCallCount = 0;

  @override
  bool get isModelLoaded => _loadedModelId != null;

  @override
  String? get loadedModelId => _loadedModelId;

  @override
  Future<bool> loadModel({
    required AiModelDescriptor descriptor,
    required String localFilePath,
  }) async {
    _loadedModelId = descriptor.modelId;
    return true;
  }

  @override
  Future<String> generateStructuredJson({
    required String systemPrompt,
    required String userPrompt,
    required String jsonSchema,
    int maxTokens = 256,
  }) async {
    generateCallCount += 1;
    if (shouldThrowOnGenerate) {
      throw StateError('Simulated :ai_engine OOM restart');
    }
    if (_responseBuilder != null) {
      return _responseBuilder(userPrompt);
    }
    return jsonEncode({'toolName': 'none', 'arguments': <String, Object?>{}});
  }

  @override
  Future<void> unloadModel() async {
    _loadedModelId = null;
  }
}

/// Safe [AgentRuntime] wrapper over an [OnDeviceLlmEngine].
///
/// Enforces zero-trust guardrails on LLM output (Spec 04 Section 3 & Section 5):
/// 1. Runs pre-LLM hard-blocked intent detection (never sends forbidden asks to SLM).
/// 2. Passes only sanitized minimal store catalog records into the prompt (zero customer PII).
/// 3. Validates every tool name & argument schema against `packages/shared/src/agent-tools.ts`
///    (including blast-radius cap <= 20, HH:MM store hours, weight step bounds, UUID format).
/// 4. Verifies referenced `storeProductId` / `categoryId` values exist in local grounded
///    candidates (eliminates small-model UUID hallucination).
/// 5. Falls back cleanly to [Tier0RuleAgentRuntime] if the LLM throws/restarts or returns
///    malformed JSON.
class LlmBackedAgentRuntime implements AgentRuntime {
  LlmBackedAgentRuntime({
    required OnDeviceLlmEngine llmEngine,
    AgentRuntime fallbackRuntime = const Tier0RuleAgentRuntime(),
    this.supportedTier = AiDeviceTier.tier1Slm1b,
  })  : _llmEngine = llmEngine,
        _fallbackRuntime = fallbackRuntime;

  final OnDeviceLlmEngine _llmEngine;
  final AgentRuntime _fallbackRuntime;

  @override
  String get runtimeName => 'on_device_slm_runtime';

  @override
  final AiDeviceTier supportedTier;

  static final RegExp _uuidRegex = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );
  static final RegExp _hhMmRegex = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');
  static final RegExp _isoDateRegex = RegExp(r'^\d{4}-\d{2}-\d{2}$');

  static const String _systemPrompt =
      'You are ParamKirana on-device shop assistant. Emit ONLY one JSON object '
      '{"toolName": string, "arguments": object, "confidence": number}. '
      'Use ONLY storeProductId values provided in groundedProducts. '
      'Never propose UPI, auth, staff, delete store, live order, or customer PII actions.';

  static const String _toolJsonSchema =
      '{"type":"object","required":["toolName","arguments"],'
      '"properties":{"toolName":{"type":"string"},"arguments":{"type":"object"},"confidence":{"type":"number"}}}';

  @override
  Future<AgentRuntimeResult> interpret({
    required String utterance,
    required AgentGroundingContext context,
  }) async {
    final cleaned = sanitizePromptText(utterance);
    if (cleaned.isEmpty) {
      return const AgentUnrecognizedIntent(reasonCode: 'EMPTY_UTTERANCE');
    }

    // 1. Pre-LLM hard-blocked intent check (prevents prompt-injected forbidden asks).
    final blocked = Tier0RuleAgentRuntime.detectBlockedIntent(cleaned);
    if (blocked != null) {
      return blocked;
    }

    // 2. Build compact, sanitized prompt (<1,024 tokens) with zero customer PII.
    final promptPayload = jsonEncode({
      'utterance': cleaned,
      'storeIsOpenNow': context.storeIsOpenNow,
      'groundedProducts':
          context.boundedProducts.map((p) => p.toPromptJson()).toList(),
    });

    String rawJson;
    try {
      rawJson = await _llmEngine.generateStructuredJson(
        systemPrompt: _systemPrompt,
        userPrompt: promptPayload,
        jsonSchema: _toolJsonSchema,
      );
    } catch (_) {
      // Isolated `:ai_engine` crash/OOM recovery: gracefully fall back to Tier 0 rules.
      return _fallbackRuntime.interpret(utterance: cleaned, context: context);
    }

    final parsed = _validateAndBuildResult(
      rawJson: rawJson,
      context: context,
      originalUtterance: cleaned,
    );
    if (parsed != null) {
      return parsed;
    }

    return _fallbackRuntime.interpret(utterance: cleaned, context: context);
  }

  AgentRuntimeResult? _validateAndBuildResult({
    required String rawJson,
    required AgentGroundingContext context,
    required String originalUtterance,
  }) {
    Object? decoded;
    try {
      decoded = jsonDecode(rawJson);
    } catch (_) {
      return null;
    }
    if (decoded is! Map<String, dynamic>) {
      return null;
    }

    final rawToolName = decoded['toolName'];
    if (rawToolName is! String) {
      return null;
    }
    final toolName = rawToolName.trim();
    if (toolName.isEmpty || toolName == 'none') {
      return null;
    }

    if (AgentToolRegistry.isForbiddenTool(toolName)) {
      return AgentBlockedIntent(
        reasonCode: 'TOOL_FORBIDDEN',
        attemptedCapability: toolName,
      );
    }

    if (!AgentToolRegistry.isAllowedTool(toolName)) {
      return null;
    }

    final rawArgs = decoded['arguments'];
    if (rawArgs is! Map<String, dynamic>) {
      return null;
    }

    final rawConfidence = decoded['confidence'];
    final confidence = rawConfidence is num
        ? rawConfidence.toDouble().clamp(0.0, 1.0)
        : 0.85;

    final groundedById = {
      for (final p in context.boundedProducts) p.storeProductId: p,
    };
    final groundedCategoryIds = {
      for (final p in context.boundedProducts) p.categoryId,
    };

    switch (toolName) {
      case 'update_item_price':
        return _validateUpdateItemPrice(
          rawArgs: rawArgs,
          groundedById: groundedById,
          confidence: confidence,
          originalUtterance: originalUtterance,
        );
      case 'toggle_item_stock':
        return _validateToggleItemStock(
          rawArgs: rawArgs,
          groundedById: groundedById,
          confidence: confidence,
          originalUtterance: originalUtterance,
        );
      case 'bulk_adjust_category_price':
        return _validateBulkAdjustCategoryPrice(
          rawArgs: rawArgs,
          groundedCategoryIds: groundedCategoryIds,
          confidence: confidence,
          originalUtterance: originalUtterance,
        );
      case 'add_item_from_master':
        return _validateAddItemFromMaster(
          rawArgs: rawArgs,
          confidence: confidence,
          originalUtterance: originalUtterance,
        );
      case 'update_loose_item_price':
        return _validateUpdateLooseItemPrice(
          rawArgs: rawArgs,
          groundedById: groundedById,
          confidence: confidence,
          originalUtterance: originalUtterance,
        );
      case 'update_store_hours':
        return _validateUpdateStoreHours(
          rawArgs: rawArgs,
          confidence: confidence,
        );
      case 'toggle_store_open_status':
        final isOpenNow = rawArgs['isOpenNow'];
        if (isOpenNow is! bool) return null;
        return AgentToolCallProposal(
          toolName: toolName,
          arguments: Map<String, Object?>.unmodifiable({
            'isOpenNow': isOpenNow,
          }),
          isMutating: true,
          confidence: confidence,
          reasoning: 'Validated on-device SLM tool proposal',
        );
      case 'search_store_items':
      case 'search_master_catalog':
        final query = rawArgs['query'];
        if (query is! String || sanitizePromptText(query).isEmpty) return null;
        final limit = rawArgs['limit'];
        if (limit != null && (limit is! int || limit < 1 || limit > 10)) {
          return null;
        }
        final categoryId = rawArgs['categoryId'];
        if (toolName == 'search_master_catalog' &&
            categoryId != null &&
            (categoryId is! String || !_uuidRegex.hasMatch(categoryId.trim()))) {
          return null;
        }
        return AgentToolCallProposal(
          toolName: toolName,
          arguments: Map<String, Object?>.unmodifiable({
            'query': sanitizePromptText(query),
            if (limit != null) 'limit': limit,
            if (toolName == 'search_master_catalog' && categoryId is String)
              'categoryId': categoryId.trim(),
          }),
          isMutating: false,
          confidence: confidence,
          reasoning: 'Validated on-device SLM read query',
        );
      case 'list_out_of_stock_items':
        final limit = rawArgs['limit'];
        if (limit != null && (limit is! int || limit < 1 || limit > 50)) {
          return null;
        }
        return AgentToolCallProposal(
          toolName: toolName,
          arguments: Map<String, Object?>.unmodifiable({
            if (limit != null) 'limit': limit,
          }),
          isMutating: false,
          confidence: confidence,
          reasoning: 'Validated on-device SLM read query',
        );
      case 'get_store_hours':
        return AgentToolCallProposal(
          toolName: toolName,
          arguments: const {},
          isMutating: false,
          confidence: confidence,
          reasoning: 'Validated on-device SLM read query',
        );
      case 'get_daily_summary':
        final date = rawArgs['date'];
        if (date != null &&
            (date is! String || !_isoDateRegex.hasMatch(date.trim()))) {
          return null;
        }
        return AgentToolCallProposal(
          toolName: toolName,
          arguments: Map<String, Object?>.unmodifiable({
            if (date is String) 'date': date.trim(),
          }),
          isMutating: false,
          confidence: confidence,
          reasoning: 'Validated on-device SLM read query',
        );
      default:
        return null;
    }
  }

  AgentRuntimeResult? _validateUpdateItemPrice({
    required Map<String, dynamic> rawArgs,
    required Map<String, GroundedProductCandidate> groundedById,
    required double confidence,
    required String originalUtterance,
  }) {
    final rawId = rawArgs['storeProductId'];
    if (rawId is! String) return null;
    final productId = rawId.trim();
    final matched = groundedById[productId];
    if (matched == null) {
      return AgentUnrecognizedIntent(
        reasonCode: 'HALLUCINATED_PRODUCT_ID',
        originalUtterance: originalUtterance,
      );
    }
    final paise = rawArgs['newPricePaise'];
    if (paise is! int || paise <= 0 || paise > 100000000) {
      return AgentUnrecognizedIntent(
        reasonCode: 'INVALID_PRICE',
        originalUtterance: originalUtterance,
      );
    }
    return AgentToolCallProposal(
      toolName: 'update_item_price',
      arguments: Map<String, Object?>.unmodifiable({
        'storeProductId': productId,
        'newPricePaise': paise,
      }),
      isMutating: true,
      confidence: confidence,
      matchedProduct: matched,
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  AgentRuntimeResult? _validateToggleItemStock({
    required Map<String, dynamic> rawArgs,
    required Map<String, GroundedProductCandidate> groundedById,
    required double confidence,
    required String originalUtterance,
  }) {
    final idsRaw = rawArgs['storeProductIds'];
    final inStock = rawArgs['inStock'];
    if (idsRaw is! List || idsRaw.isEmpty || inStock is! bool) {
      return null;
    }
    if (idsRaw.length > AgentToolRegistry.maxBulkItemsPerAction) {
      return AgentUnrecognizedIntent(
        reasonCode: 'BLAST_RADIUS_EXCEEDED',
        originalUtterance: originalUtterance,
      );
    }
    final ids = <String>[];
    for (final entry in idsRaw) {
      if (entry is! String) return null;
      final trimmed = entry.trim();
      if (!groundedById.containsKey(trimmed)) {
        return AgentUnrecognizedIntent(
          reasonCode: 'HALLUCINATED_PRODUCT_ID',
          originalUtterance: originalUtterance,
        );
      }
      ids.add(trimmed);
    }
    return AgentToolCallProposal(
      toolName: 'toggle_item_stock',
      arguments: Map<String, Object?>.unmodifiable({
        'storeProductIds': List<String>.unmodifiable(ids),
        'inStock': inStock,
      }),
      isMutating: true,
      confidence: confidence,
      matchedProduct: groundedById[ids.first],
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  AgentRuntimeResult? _validateBulkAdjustCategoryPrice({
    required Map<String, dynamic> rawArgs,
    required Set<String> groundedCategoryIds,
    required double confidence,
    required String originalUtterance,
  }) {
    final rawCategoryId = rawArgs['categoryId'];
    final adjustmentType = rawArgs['adjustmentType'];
    final delta = rawArgs['delta'];
    final maxItems = rawArgs['maxItems'] ?? AgentToolRegistry.maxBulkItemsPerAction;

    if (rawCategoryId is! String ||
        !_uuidRegex.hasMatch(rawCategoryId.trim()) ||
        (adjustmentType != 'PERCENT' && adjustmentType != 'FLAT_PAISE') ||
        delta is! num ||
        !delta.isFinite ||
        delta == 0) {
      return null;
    }
    final categoryId = rawCategoryId.trim();
    if (!groundedCategoryIds.contains(categoryId)) {
      return AgentUnrecognizedIntent(
        reasonCode: 'HALLUCINATED_CATEGORY_ID',
        originalUtterance: originalUtterance,
      );
    }
    if (maxItems is! int || maxItems < 1) {
      return null;
    }
    if (maxItems > AgentToolRegistry.maxBulkItemsPerAction) {
      return AgentUnrecognizedIntent(
        reasonCode: 'BLAST_RADIUS_EXCEEDED',
        originalUtterance: originalUtterance,
      );
    }
    return AgentToolCallProposal(
      toolName: 'bulk_adjust_category_price',
      arguments: Map<String, Object?>.unmodifiable({
        'categoryId': categoryId,
        'adjustmentType': adjustmentType,
        'delta': delta,
        'maxItems': maxItems,
      }),
      isMutating: true,
      confidence: confidence,
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  AgentRuntimeResult? _validateAddItemFromMaster({
    required Map<String, dynamic> rawArgs,
    required double confidence,
    required String originalUtterance,
  }) {
    final rawMasterId = rawArgs['masterProductId'];
    if (rawMasterId is! String || !_uuidRegex.hasMatch(rawMasterId.trim())) {
      return null;
    }
    final pricePaise = rawArgs['pricePaise'];
    if (pricePaise != null &&
        (pricePaise is! int || pricePaise <= 0 || pricePaise > 100000000)) {
      return AgentUnrecognizedIntent(
        reasonCode: 'INVALID_PRICE',
        originalUtterance: originalUtterance,
      );
    }
    final inStock = rawArgs['inStock'] ?? true;
    if (inStock is! bool) {
      return null;
    }
    return AgentToolCallProposal(
      toolName: 'add_item_from_master',
      arguments: Map<String, Object?>.unmodifiable({
        'masterProductId': rawMasterId.trim(),
        if (pricePaise != null) 'pricePaise': pricePaise,
        'inStock': inStock,
      }),
      isMutating: true,
      confidence: confidence,
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  AgentRuntimeResult? _validateUpdateLooseItemPrice({
    required Map<String, dynamic> rawArgs,
    required Map<String, GroundedProductCandidate> groundedById,
    required double confidence,
    required String originalUtterance,
  }) {
    final rawId = rawArgs['storeProductId'];
    if (rawId is! String) return null;
    final productId = rawId.trim();
    final matched = groundedById[productId];
    if (matched == null) {
      return AgentUnrecognizedIntent(
        reasonCode: 'HALLUCINATED_PRODUCT_ID',
        originalUtterance: originalUtterance,
      );
    }
    final paise = rawArgs['pricePerBaseUnitPaise'];
    if (paise is! int || paise <= 0 || paise > 100000000) {
      return AgentUnrecognizedIntent(
        reasonCode: 'INVALID_PRICE',
        originalUtterance: originalUtterance,
      );
    }
    final rawSteps = rawArgs['weightStepsGrams'];
    List<int>? validatedSteps;
    if (rawSteps != null) {
      if (rawSteps is! List || rawSteps.isEmpty || rawSteps.length > 6) {
        return null;
      }
      final parsedSteps = <int>[];
      for (final step in rawSteps) {
        if (step is! int ||
            step < AgentToolRegistry.looseWeightStepMinGrams ||
            step > AgentToolRegistry.looseWeightStepMaxGrams) {
          return null;
        }
        parsedSteps.add(step);
      }
      validatedSteps = List<int>.unmodifiable(parsedSteps);
    }
    return AgentToolCallProposal(
      toolName: 'update_loose_item_price',
      arguments: Map<String, Object?>.unmodifiable({
        'storeProductId': productId,
        'pricePerBaseUnitPaise': paise,
        if (validatedSteps != null) 'weightStepsGrams': validatedSteps,
      }),
      isMutating: true,
      confidence: confidence,
      matchedProduct: matched,
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  AgentRuntimeResult? _validateUpdateStoreHours({
    required Map<String, dynamic> rawArgs,
    required double confidence,
  }) {
    final dayOfWeek = rawArgs['dayOfWeek'];
    final validDay = (dayOfWeek is int && dayOfWeek >= 0 && dayOfWeek <= 6) ||
        dayOfWeek == 'ALL';
    final openTime = rawArgs['openTime'];
    final closeTime = rawArgs['closeTime'];
    final isClosed = rawArgs['isClosed'] ?? false;

    if (!validDay ||
        openTime is! String ||
        !_hhMmRegex.hasMatch(openTime.trim()) ||
        closeTime is! String ||
        !_hhMmRegex.hasMatch(closeTime.trim()) ||
        isClosed is! bool) {
      return null;
    }
    return AgentToolCallProposal(
      toolName: 'update_store_hours',
      arguments: Map<String, Object?>.unmodifiable({
        'dayOfWeek': dayOfWeek,
        'openTime': openTime.trim(),
        'closeTime': closeTime.trim(),
        'isClosed': isClosed,
      }),
      isMutating: true,
      confidence: confidence,
      reasoning: 'Validated on-device SLM tool proposal',
    );
  }

  @override
  Future<void> dispose() async {
    await _llmEngine.unloadModel();
    await _fallbackRuntime.dispose();
  }
}
