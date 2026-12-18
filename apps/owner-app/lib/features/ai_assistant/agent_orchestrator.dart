import 'dart:math' as math;

import 'package:uuid/uuid.dart';

import '../../core/db/owner_database.dart';
import '../../core/feature_flags.dart';
import '../../core/logging/safe_logger.dart';
import '../../core/models/owner_models.dart';
import '../../core/network/owner_api_client.dart';
import 'agent_proposal_models.dart';
import 'runtime/agent_runtime_interfaces.dart';
import 'runtime/agent_runtime_models.dart';

/// Fast (<50 ms) local Drift catalog grounder for on-device AI prompts.
///
/// Queries ONLY `local_store_products` scoped by `storeId`. NEVER touches
/// `local_orders_today`, customer names, delivery notes, or addresses
/// (Spec 04 Layer 4 & AGENTS.md §14).
class DriftCatalogGrounder {
  const DriftCatalogGrounder({required OwnerDatabase database})
      : _db = database;

  final OwnerDatabase _db;

  static const Map<String, String> _kanglishSynonyms = {
    'halu': 'milk',
    'haalu': 'milk',
    'uppu': 'salt',
    'sakkare': 'sugar',
    'sakare': 'sugar',
    'akki': 'rice',
    'enne': 'oil',
    'bele': 'dal',
    'toor': 'tur',
    'biskut': 'biscuit',
    'chaha': 'tea',
    'kapi': 'coffee',
    'motte': 'egg',
    'sabun': 'soap',
    'atta': 'wheat flour',
  };

  static const Set<String> _commandStopWords = {
    'please',
    'make',
    'set',
    'change',
    'update',
    'put',
    'mark',
    'the',
    'it',
    'to',
    'at',
    'for',
    'of',
    'price',
    'rate',
    'cost',
    'rs',
    'inr',
    'rupee',
    'rupees',
    'only',
    'item',
    'items',
    'product',
    'products',
    'back',
    'now',
    'as',
    'is',
    'be',
    'out',
    'in',
    'stock',
    'available',
    'unavailable',
    'no',
    'not',
    'finished',
    'khatam',
    'illa',
    'sold',
    'all',
    'show',
    'list',
    'check',
    'search',
    'find',
  };

  /// Matches unit-qualified pack quantities ("5 kg", "500 ml", "250 g") so
  /// pack sizes boost candidate ranking while bare trailing prices are ignored.
  static final RegExp _unitQualifiedRegex = RegExp(
    r'(\d+(?:\.\d+)?)\s*(kg|g|gm|gms|gram|grams|ml|l|ltr|litre|litres|pcs|pc|pack|packs)\b',
    caseSensitive: false,
  );

  /// Finds the top [maxCandidates] local store products matching [utterance],
  /// strictly capped at [AgentToolRegistry.maxGroundingCandidates] (5) for
  /// compact on-device SLM prompts.
  Future<List<GroundedProductCandidate>> findTopCandidates({
    required String storeId,
    required String utterance,
    int maxCandidates = AgentToolRegistry.maxGroundingCandidates,
  }) async {
    final limit = math.min(
      maxCandidates.clamp(1, AgentToolRegistry.maxGroundingCandidates),
      AgentToolRegistry.maxGroundingCandidates,
    );
    final rows = await _scoreAndRankRows(
      storeId: storeId,
      utterance: utterance,
      limit: limit,
    );
    return rows.map(_toGroundedCandidate).toList();
  }

  /// Instant local Drift query for `list_out_of_stock_items` (up to 50 items).
  Future<List<AgentReadProductSummary>> listOutOfStockItems({
    required String storeId,
    int limit = 50,
  }) async {
    final rows = await _db.searchStoreProducts(storeId);
    final out = rows.where((r) => !r.inStock).take(limit.clamp(1, 50));
    return out
        .map(
          (r) => AgentReadProductSummary(
            name: sanitizePromptText(r.nameEn),
            packSizeLabel: r.packSizeLabel == null
                ? null
                : sanitizePromptText(r.packSizeLabel!),
            pricePaise: r.pricePaise,
            mrpPaise: r.mrpPaise,
            inStock: r.inStock,
          ),
        )
        .toList();
  }

  /// Instant local Drift query for `search_store_items` (Spec 04 §4.1: max 10).
  Future<List<AgentReadProductSummary>> searchStoreItems({
    required String storeId,
    required String query,
    int limit = 10,
  }) async {
    final rows = await _scoreAndRankRows(
      storeId: storeId,
      utterance: query,
      limit: limit.clamp(1, 10),
    );
    return rows
        .map(
          (r) => AgentReadProductSummary(
            name: sanitizePromptText(r.nameEn),
            packSizeLabel: r.packSizeLabel == null
                ? null
                : sanitizePromptText(r.packSizeLabel!),
            pricePaise: r.pricePaise,
            mrpPaise: r.mrpPaise,
            inStock: r.inStock,
          ),
        )
        .toList();
  }

  Future<List<LocalStoreProductRow>> _scoreAndRankRows({
    required String storeId,
    required String utterance,
    required int limit,
  }) async {
    final queryTokens = _tokenizeForGrounding(utterance);
    if (queryTokens.isEmpty) {
      return const [];
    }

    final rows = await _db.searchStoreProducts(storeId);
    if (rows.isEmpty) {
      return const [];
    }

    final scored = <_ScoredRow>[];
    for (final row in rows) {
      final candidateText = [
        row.nameEn,
        row.nameKn ?? '',
        row.brand ?? '',
        row.packSizeLabel ?? '',
        row.categoryNameEn ?? '',
      ].join(' ');
      final rowTokens = _tokenizeForGrounding(candidateText);
      if (rowTokens.isEmpty) continue;

      var matched = 0.0;
      for (final q in queryTokens) {
        if (rowTokens.contains(q)) {
          matched += 1.0;
        } else if (rowTokens.any(
          (r) =>
              r.length >= 3 &&
              q.length >= 3 &&
              (r.startsWith(q) || q.startsWith(r)),
        )) {
          matched += 0.75;
        }
      }
      if (matched <= 0) continue;

      final queryCoverage = matched / queryTokens.length;
      final rowCoverage = (matched / rowTokens.length).clamp(0.0, 1.0);
      final score = (queryCoverage * 0.75) + (rowCoverage * 0.25);
      scored.add(_ScoredRow(row: row, score: score));
    }

    scored.sort((a, b) {
      final byScore = b.score.compareTo(a.score);
      if (byScore != 0) return byScore;
      return a.row.nameEn.compareTo(b.row.nameEn);
    });

    return scored.take(limit).map((entry) => entry.row).toList();
  }

  GroundedProductCandidate _toGroundedCandidate(LocalStoreProductRow row) {
    return GroundedProductCandidate(
      storeProductId: row.id,
      categoryId: row.categoryId,
      nameEn: row.nameEn,
      nameKn: row.nameKn,
      brand: row.brand,
      packSizeLabel: row.packSizeLabel,
      imageUrl: row.imageUrl,
      pricePaise: row.pricePaise,
      mrpPaise: row.mrpPaise,
      unitType: row.unitType,
      inStock: row.inStock,
    );
  }

  Set<String> _tokenizeForGrounding(String text) {
    final lower = text.toLowerCase();
    final tokens = <String>{};

    // Preserve unit-qualified pack quantities (e.g. "5 kg" -> "5kg", "500 ml" -> "500ml")
    // so multi-size brand variants rank accurately within top-5 grounding.
    final withoutUnits = lower.replaceAllMapped(_unitQualifiedRegex, (m) {
      final qty = m.group(1)!;
      final unit = _canonicalUnit(m.group(2)!);
      tokens.add('$qty$unit');
      return ' ';
    });

    final normalized = withoutUnits
        .replaceAll(RegExp(r'[^a-z0-9\u0C80-\u0CFF]+'), ' ')
        .trim();
    if (normalized.isEmpty) return tokens;

    for (final raw in normalized.split(RegExp(r'\s+'))) {
      if (raw.isEmpty || _commandStopWords.contains(raw)) continue;
      // Ignore bare trailing price numbers now that unit-qualified sizes are captured.
      if (RegExp(r'^\d+$').hasMatch(raw)) continue;
      tokens.add(raw);
      final synonym = _kanglishSynonyms[raw];
      if (synonym != null) {
        tokens.addAll(synonym.split(' '));
      }
    }
    return tokens;
  }

  String _canonicalUnit(String raw) {
    switch (raw) {
      case 'gm':
      case 'gms':
      case 'gram':
      case 'grams':
        return 'g';
      case 'ltr':
      case 'litre':
      case 'litres':
        return 'l';
      case 'pc':
        return 'pcs';
      case 'packs':
        return 'pack';
      default:
        return raw;
    }
  }
}

/// Orchestrates on-device AI grounding, read-only execution, Two-Phase Commit
/// proposal drafting, confirmed API execution, and 10-second Undo (B-11).
class AgentOrchestrator {
  AgentOrchestrator({
    required OwnerDatabase database,
    required OwnerApiGateway api,
    required AgentRuntime runtime,
    required SafeLogger logger,
    required String? Function() getStoreId,
    required OwnerStoreProfile? Function() getStoreProfile,
    required OwnerFeatureFlags Function() getFeatureFlags,
    String Function()? generateActionId,
    DateTime Function()? nowUtc,
    Future<void> Function(String storeId)? onBeforeProductMutation,
    Future<void> Function()? onStateMutated,
  })  : _db = database,
        _grounder = DriftCatalogGrounder(database: database),
        _api = api,
        _runtime = runtime,
        _logger = logger,
        _getStoreId = getStoreId,
        _getStoreProfile = getStoreProfile,
        _getFeatureFlags = getFeatureFlags,
        _generateActionId = generateActionId ?? const Uuid().v4,
        _nowUtc = nowUtc ?? (() => DateTime.now().toUtc()),
        _onBeforeProductMutation = onBeforeProductMutation,
        _onStateMutated = onStateMutated;

  static const Duration undoWindow = Duration(seconds: 10);

  final OwnerDatabase _db;
  final DriftCatalogGrounder _grounder;
  final OwnerApiGateway _api;
  final AgentRuntime _runtime;
  final SafeLogger _logger;
  final String? Function() _getStoreId;
  final OwnerStoreProfile? Function() _getStoreProfile;
  final OwnerFeatureFlags Function() _getFeatureFlags;
  final String Function() _generateActionId;
  final DateTime Function() _nowUtc;
  final Future<void> Function(String storeId)? _onBeforeProductMutation;
  final Future<void> Function()? _onStateMutated;

  static const List<String> _dayKeys = [
    'sun',
    'mon',
    'tue',
    'wed',
    'thu',
    'fri',
    'sat',
  ];

  static final RegExp _uuidRegex = RegExp(
    r'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$',
  );
  static final RegExp _hhMmRegex = RegExp(r'^([01]\d|2[0-3]):[0-5]\d$');

  /// Mirror of `calculatePriceDeltaPercent` in `agent-policy.util.ts`.
  static double calculatePriceDeltaPercent(
    int currentPricePaise,
    int proposedPricePaise,
  ) {
    if (currentPricePaise <= 0) return 100.0;
    final raw =
        ((proposedPricePaise - currentPricePaise).abs() / currentPricePaise) *
            100.0;
    return (raw * 100).round() / 100.0;
  }

  /// Processes an owner voice/text utterance:
  /// - Read-only tools execute immediately.
  /// - Mutating tools NEVER execute here; they return a [ProposedActionDraft]
  ///   with a Before -> After diff and unique UUID `agentActionId`.
  Future<AgentTurnOutcome> processUtterance(String rawUtterance) async {
    if (!_getFeatureFlags().aiAssistantEnabled) {
      return const AgentFeatureDisabledOutcome();
    }

    final storeId = _getStoreId();
    if (storeId == null || storeId.isEmpty) {
      return const AgentUnrecognizedOutcome(reasonCode: 'NO_ACTIVE_STORE');
    }

    final utterance = sanitizePromptText(rawUtterance);
    if (utterance.isEmpty) {
      return const AgentUnrecognizedOutcome(reasonCode: 'EMPTY_UTTERANCE');
    }

    final storeProfile = _getStoreProfile();

    // 1. Fast local Drift SQLite grounding (strictly catalog-only, zero customer PII).
    final candidates = await _grounder.findTopCandidates(
      storeId: storeId,
      utterance: utterance,
    );
    final context = AgentGroundingContext(
      storeId: storeId,
      storeIsOpenNow: storeProfile?.isOpenNow ?? true,
      matchedProducts: candidates,
    );

    // 2. Run on-device AgentRuntime (Tier 0 rules or Tier 1/2 SLM).
    final runtimeResult = await _runtime.interpret(
      utterance: utterance,
      context: context,
    );

    switch (runtimeResult) {
      case AgentBlockedIntent(:final reasonCode, :final attemptedCapability):
        _logger.info('On-device AI blocked forbidden intent', {
          'reasonCode': reasonCode,
          'capability': attemptedCapability ?? 'unknown',
        });
        return AgentBlockedOutcome(
          reasonCode: reasonCode,
          attemptedCapability: attemptedCapability,
        );

      case AgentUnrecognizedIntent(:final reasonCode):
        return AgentUnrecognizedOutcome(reasonCode: reasonCode);

      case AgentToolCallProposal():
        return _handleProposal(
          storeId: storeId,
          storeProfile: storeProfile,
          proposal: runtimeResult,
        );
    }
  }

  Future<AgentTurnOutcome> _handleProposal({
    required String storeId,
    required OwnerStoreProfile? storeProfile,
    required AgentToolCallProposal proposal,
  }) async {
    final toolName = proposal.toolName;

    // Defense in depth: re-check allowlist & forbidden tools regardless of runtime.
    if (AgentToolRegistry.isForbiddenTool(toolName)) {
      return AgentBlockedOutcome(
        reasonCode: 'TOOL_FORBIDDEN',
        attemptedCapability: toolName,
      );
    }
    if (!AgentToolRegistry.isAllowedTool(toolName)) {
      return const AgentUnrecognizedOutcome(reasonCode: 'TOOL_NOT_ALLOWED');
    }

    if (AgentToolRegistry.isReadOnlyTool(toolName)) {
      return _executeReadOnlyTool(
        storeId: storeId,
        storeProfile: storeProfile,
        proposal: proposal,
      );
    }

    return _buildMutatingDraft(
      storeId: storeId,
      storeProfile: storeProfile,
      proposal: proposal,
    );
  }

  Future<AgentTurnOutcome> _executeReadOnlyTool({
    required String storeId,
    required OwnerStoreProfile? storeProfile,
    required AgentToolCallProposal proposal,
  }) async {
    switch (proposal.toolName) {
      case 'list_out_of_stock_items':
        final rawLimit = proposal.arguments['limit'];
        final limit = rawLimit is int ? rawLimit.clamp(1, 50) : 50;
        final items = await _grounder.listOutOfStockItems(
          storeId: storeId,
          limit: limit,
        );
        return AgentReadAnswerOutcome(
          kind: AgentReadAnswerKind.outOfStockItems,
          products: items,
        );

      case 'search_store_items':
        final query = (proposal.arguments['query'] as String?)?.trim() ?? '';
        final rawLimit = proposal.arguments['limit'];
        final limit = rawLimit is int ? rawLimit.clamp(1, 10) : 10;
        final items = await _grounder.searchStoreItems(
          storeId: storeId,
          query: query,
          limit: limit,
        );
        return AgentReadAnswerOutcome(
          kind: AgentReadAnswerKind.storeItemMatches,
          products: items,
          query: query,
        );

      case 'search_master_catalog':
        final query = (proposal.arguments['query'] as String?)?.trim() ?? '';
        final categoryId = proposal.arguments['categoryId'] as String?;
        final rawLimit = proposal.arguments['limit'];
        final limit = rawLimit is int ? rawLimit.clamp(1, 10) : 5;
        try {
          final masterItems = await _api.listMasterCatalog(
            categoryId: categoryId,
            query: query,
            limit: limit,
          );
          return AgentReadAnswerOutcome(
            kind: AgentReadAnswerKind.masterCatalogMatches,
            products: masterItems
                .map(
                  (m) => AgentReadProductSummary(
                    name: sanitizePromptText(m.nameEn),
                    packSizeLabel: m.packSizeLabel.trim().isEmpty
                        ? null
                        : sanitizePromptText(m.packSizeLabel),
                    pricePaise: m.mrpPaise,
                    mrpPaise: m.mrpPaise,
                    inStock: true,
                  ),
                )
                .toList(),
            query: query,
          );
        } on OwnerApiException catch (err) {
          _logger.warn('Master catalog read query failed', {
            'code': err.code ?? 'NETWORK',
          });
          return const AgentUnrecognizedOutcome(
            reasonCode: 'READ_QUERY_FAILED',
          );
        }

      case 'get_store_hours':
        return AgentReadAnswerOutcome(
          kind: AgentReadAnswerKind.storeHours,
          storeHours: storeProfile?.hours ?? StoreHours.defaultHours,
          storeIsOpenNow: storeProfile?.isOpenNow ?? true,
        );

      case 'get_daily_summary':
        final dateIst = proposal.arguments['date'] as String?;
        try {
          final summary = await _api.getDailySummary(dateIst: dateIst);
          return AgentReadAnswerOutcome(
            kind: AgentReadAnswerKind.dailySummary,
            dailySummary: summary,
          );
        } on OwnerApiException catch (err) {
          _logger.warn('Daily summary read query failed', {
            'code': err.code ?? 'NETWORK',
          });
          return const AgentUnrecognizedOutcome(
            reasonCode: 'READ_QUERY_FAILED',
          );
        }

      default:
        return const AgentUnrecognizedOutcome(reasonCode: 'TOOL_NOT_ALLOWED');
    }
  }

  Future<AgentTurnOutcome> _buildMutatingDraft({
    required String storeId,
    required OwnerStoreProfile? storeProfile,
    required AgentToolCallProposal proposal,
  }) async {
    final actionId = _generateActionId();
    final args = proposal.arguments;

    switch (proposal.toolName) {
      case 'update_item_price':
        return _draftUpdateItemPrice(
          storeId: storeId,
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      case 'toggle_item_stock':
        return _draftToggleItemStock(
          storeId: storeId,
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      case 'update_loose_item_price':
        return _draftUpdateLooseItemPrice(
          storeId: storeId,
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      case 'bulk_adjust_category_price':
        return _draftBulkAdjustCategoryPrice(
          storeId: storeId,
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      case 'add_item_from_master':
        return _draftAddItemFromMaster(
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      case 'toggle_store_open_status':
        final isOpenNow = args['isOpenNow'];
        if (isOpenNow is! bool) {
          return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
        }
        final beforeOpen = storeProfile?.isOpenNow ?? true;
        final shopName = storeProfile?.name ?? '';
        return AgentProposalOutcome(
          draft: ProposedActionDraft(
            agentActionId: actionId,
            toolName: 'toggle_store_open_status',
            arguments: Map<String, Object?>.unmodifiable({
              'isOpenNow': isOpenNow,
            }),
            displayTitle: shopName,
            beforeStoreOpen: beforeOpen,
            afterStoreOpen: isOpenNow,
            undoMutation: InverseMutationDraft(
              toolName: 'toggle_store_open_status',
              arguments: Map<String, Object?>.unmodifiable({
                'isOpenNow': beforeOpen,
              }),
              displayTitle: shopName,
            ),
            confidence: proposal.confidence,
          ),
        );

      case 'update_store_hours':
        return _draftUpdateStoreHours(
          storeProfile: storeProfile,
          actionId: actionId,
          args: args,
          confidence: proposal.confidence,
        );

      default:
        return const AgentUnrecognizedOutcome(reasonCode: 'TOOL_NOT_ALLOWED');
    }
  }

  Future<AgentTurnOutcome> _draftUpdateItemPrice({
    required String storeId,
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) async {
    final productId = args['storeProductId'];
    final newPricePaise = args['newPricePaise'];
    if (productId is! String ||
        !_uuidRegex.hasMatch(productId) ||
        newPricePaise is! int ||
        newPricePaise <= 0 ||
        newPricePaise > 100000000) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_PRICE');
    }

    final row = await _db.getStoreProductById(storeId, productId);
    if (row == null) {
      return const AgentUnrecognizedOutcome(reasonCode: 'NO_PRODUCT_MATCH');
    }

    final deltaPercent = calculatePriceDeltaPercent(
      row.pricePaise,
      newPricePaise,
    );

    AgentActionRiskLevel riskLevel = AgentActionRiskLevel.normal;
    String? riskReasonCode;
    if (newPricePaise > row.mrpPaise) {
      riskLevel = AgentActionRiskLevel.blockedAboveMrp;
      riskReasonCode = 'PRICE_EXCEEDS_MRP';
    } else if (deltaPercent >
        AgentToolRegistry.singleItemHighRiskDeltaPercent) {
      riskLevel = AgentActionRiskLevel.highRiskWarning;
      riskReasonCode = 'HIGH_RISK_DELTA_SINGLE';
    }

    final reverseDelta = calculatePriceDeltaPercent(
      newPricePaise,
      row.pricePaise,
    );
    final safeTitle = sanitizePromptText(row.nameEn);

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'update_item_price',
        arguments: Map<String, Object?>.unmodifiable({
          'storeProductId': row.id,
          'newPricePaise': newPricePaise,
        }),
        displayTitle: safeTitle,
        packSizeLabel: row.packSizeLabel == null
            ? null
            : sanitizePromptText(row.packSizeLabel!),
        imageUrl: row.imageUrl,
        storeProductId: row.id,
        beforePricePaise: row.pricePaise,
        afterPricePaise: newPricePaise,
        mrpPaise: row.mrpPaise,
        priceDeltaPercent: deltaPercent,
        riskLevel: riskLevel,
        riskReasonCode: riskReasonCode,
        undoMutation: riskLevel == AgentActionRiskLevel.blockedAboveMrp
            ? null
            : InverseMutationDraft(
                toolName: 'update_item_price',
                arguments: Map<String, Object?>.unmodifiable({
                  'storeProductId': row.id,
                  'newPricePaise': row.pricePaise,
                }),
                displayTitle: safeTitle,
                highRiskOverride: reverseDelta >
                    AgentToolRegistry.singleItemHighRiskDeltaPercent,
              ),
        confidence: confidence,
      ),
    );
  }

  Future<AgentTurnOutcome> _draftToggleItemStock({
    required String storeId,
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) async {
    final rawIds = args['storeProductIds'];
    final inStock = args['inStock'];
    if (rawIds is! List || rawIds.isEmpty || inStock is! bool) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
    }

    final uniqueIds = <String>{};
    for (final raw in rawIds) {
      if (raw is! String || !_uuidRegex.hasMatch(raw)) {
        return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
      }
      uniqueIds.add(raw);
    }

    if (uniqueIds.length > AgentToolRegistry.maxBulkItemsPerAction) {
      return const AgentUnrecognizedOutcome(
        reasonCode: 'BLAST_RADIUS_EXCEEDED',
      );
    }

    final rows = <LocalStoreProductRow>[];
    for (final id in uniqueIds) {
      final row = await _db.getStoreProductById(storeId, id);
      if (row == null) {
        return const AgentUnrecognizedOutcome(reasonCode: 'NO_PRODUCT_MATCH');
      }
      rows.add(row);
    }

    final first = rows.first;
    final allSamePriorState = rows.every((r) => r.inStock == first.inStock);
    final idsList = List<String>.unmodifiable(rows.map((r) => r.id));
    final title = rows.length == 1
        ? sanitizePromptText(first.nameEn)
        : '${sanitizePromptText(first.nameEn)} (+${rows.length - 1})';

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'toggle_item_stock',
        arguments: Map<String, Object?>.unmodifiable({
          'storeProductIds': idsList,
          'inStock': inStock,
        }),
        displayTitle: title,
        packSizeLabel: rows.length == 1 && first.packSizeLabel != null
            ? sanitizePromptText(first.packSizeLabel!)
            : null,
        imageUrl: rows.length == 1 ? first.imageUrl : null,
        storeProductId: rows.length == 1 ? first.id : null,
        beforeInStock: allSamePriorState ? first.inStock : null,
        afterInStock: inStock,
        affectedItemCount: rows.length,
        undoMutation: allSamePriorState
            ? InverseMutationDraft(
                toolName: 'toggle_item_stock',
                arguments: Map<String, Object?>.unmodifiable({
                  'storeProductIds': idsList,
                  'inStock': first.inStock,
                }),
                displayTitle: title,
              )
            : null,
        confidence: confidence,
      ),
    );
  }

  Future<AgentTurnOutcome> _draftUpdateLooseItemPrice({
    required String storeId,
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) async {
    final productId = args['storeProductId'];
    final pricePaise = args['pricePerBaseUnitPaise'];
    if (productId is! String ||
        !_uuidRegex.hasMatch(productId) ||
        pricePaise is! int ||
        pricePaise <= 0 ||
        pricePaise > 100000000) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_PRICE');
    }

    final row = await _db.getStoreProductById(storeId, productId);
    if (row == null) {
      return const AgentUnrecognizedOutcome(reasonCode: 'NO_PRODUCT_MATCH');
    }
    if (row.unitType != 'LOOSE_WEIGHT' && row.unitType != 'LOOSE_VOLUME') {
      return const AgentUnrecognizedOutcome(reasonCode: 'NOT_A_LOOSE_ITEM');
    }

    final existingDto = _db.decodeStoreProductRow(row);
    final rawSteps = args['weightStepsGrams'];
    List<int>? nextSteps;
    if (rawSteps != null) {
      if (rawSteps is! List || rawSteps.isEmpty || rawSteps.length > 6) {
        return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
      }
      final parsed = <int>[];
      for (final s in rawSteps) {
        if (s is! int ||
            s < AgentToolRegistry.looseWeightStepMinGrams ||
            s > AgentToolRegistry.looseWeightStepMaxGrams) {
          return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
        }
        parsed.add(s);
      }
      nextSteps = List<int>.unmodifiable(parsed);
    }

    final deltaPercent = calculatePriceDeltaPercent(row.pricePaise, pricePaise);
    AgentActionRiskLevel riskLevel = AgentActionRiskLevel.normal;
    String? riskReasonCode;
    if (pricePaise > row.mrpPaise) {
      riskLevel = AgentActionRiskLevel.blockedAboveMrp;
      riskReasonCode = 'PRICE_EXCEEDS_MRP';
    } else if (deltaPercent >
        AgentToolRegistry.singleItemHighRiskDeltaPercent) {
      riskLevel = AgentActionRiskLevel.highRiskWarning;
      riskReasonCode = 'HIGH_RISK_DELTA_SINGLE';
    }

    final reverseDelta = calculatePriceDeltaPercent(pricePaise, row.pricePaise);
    final safeTitle = sanitizePromptText(row.nameEn);

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'update_loose_item_price',
        arguments: Map<String, Object?>.unmodifiable({
          'storeProductId': row.id,
          'pricePerBaseUnitPaise': pricePaise,
          if (nextSteps != null) 'weightStepsGrams': nextSteps,
        }),
        displayTitle: safeTitle,
        packSizeLabel: row.packSizeLabel == null
            ? null
            : sanitizePromptText(row.packSizeLabel!),
        imageUrl: row.imageUrl,
        storeProductId: row.id,
        beforePricePaise: row.pricePaise,
        afterPricePaise: pricePaise,
        mrpPaise: row.mrpPaise,
        beforeWeightStepsGrams: existingDto.weightStepsGrams,
        afterWeightStepsGrams: nextSteps ?? existingDto.weightStepsGrams,
        priceDeltaPercent: deltaPercent,
        riskLevel: riskLevel,
        riskReasonCode: riskReasonCode,
        undoMutation: riskLevel == AgentActionRiskLevel.blockedAboveMrp
            ? null
            : InverseMutationDraft(
                toolName: 'update_loose_item_price',
                arguments: Map<String, Object?>.unmodifiable({
                  'storeProductId': row.id,
                  'pricePerBaseUnitPaise': row.pricePaise,
                  if (existingDto.weightStepsGrams.isNotEmpty)
                    'weightStepsGrams': existingDto.weightStepsGrams,
                }),
                displayTitle: safeTitle,
                highRiskOverride: reverseDelta >
                    AgentToolRegistry.singleItemHighRiskDeltaPercent,
              ),
        confidence: confidence,
      ),
    );
  }

  Future<AgentTurnOutcome> _draftBulkAdjustCategoryPrice({
    required String storeId,
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) async {
    final categoryId = args['categoryId'];
    final adjustmentType = args['adjustmentType'];
    final delta = args['delta'];
    final maxItems =
        args['maxItems'] ?? AgentToolRegistry.maxBulkItemsPerAction;

    if (categoryId is! String ||
        !_uuidRegex.hasMatch(categoryId) ||
        (adjustmentType != 'PERCENT' && adjustmentType != 'FLAT_PAISE') ||
        delta is! num ||
        !delta.isFinite ||
        delta == 0 ||
        maxItems is! int ||
        maxItems < 1) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
    }
    if (maxItems > AgentToolRegistry.maxBulkItemsPerAction) {
      return const AgentUnrecognizedOutcome(
        reasonCode: 'BLAST_RADIUS_EXCEEDED',
      );
    }

    final rows = await _db.searchStoreProducts(
      storeId,
      categoryId: categoryId,
    );
    if (rows.isEmpty) {
      return const AgentUnrecognizedOutcome(reasonCode: 'NO_PRODUCT_MATCH');
    }
    if (rows.length > maxItems) {
      return const AgentUnrecognizedOutcome(
        reasonCode: 'BLAST_RADIUS_EXCEEDED',
      );
    }

    var maxDeltaPct = 0.0;
    var exceedsMrp = false;
    for (final row in rows) {
      final nextPrice = adjustmentType == 'PERCENT'
          ? (row.pricePaise * (1 + delta / 100)).round()
          : (row.pricePaise + delta).round();
      if (nextPrice <= 0) {
        return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_PRICE');
      }
      if (nextPrice > row.mrpPaise) {
        exceedsMrp = true;
      }
      final pct = calculatePriceDeltaPercent(row.pricePaise, nextPrice);
      if (pct > maxDeltaPct) {
        maxDeltaPct = pct;
      }
    }

    // Mirror server pre-check (`agent-gateway.service.ts:531-535`):
    // PERCENT delta > 30% requires highRiskOverride even if per-item rounding rounds down.
    final declaredPercentExceeds = adjustmentType == 'PERCENT' &&
        delta.abs() > AgentToolRegistry.bulkHighRiskDeltaPercent;
    final effectiveDeltaPct =
        declaredPercentExceeds ? math.max(maxDeltaPct, delta.abs().toDouble()) : maxDeltaPct;

    AgentActionRiskLevel riskLevel = AgentActionRiskLevel.normal;
    String? riskReasonCode;
    if (exceedsMrp) {
      riskLevel = AgentActionRiskLevel.blockedAboveMrp;
      riskReasonCode = 'PRICE_EXCEEDS_MRP';
    } else if (declaredPercentExceeds ||
        maxDeltaPct > AgentToolRegistry.bulkHighRiskDeltaPercent) {
      riskLevel = AgentActionRiskLevel.highRiskWarning;
      riskReasonCode = 'HIGH_RISK_DELTA_BULK';
    }

    final categoryName = rows.first.categoryNameEn != null
        ? sanitizePromptText(rows.first.categoryNameEn!)
        : '';

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'bulk_adjust_category_price',
        arguments: Map<String, Object?>.unmodifiable({
          'categoryId': categoryId,
          'adjustmentType': adjustmentType,
          'delta': delta,
          'maxItems': maxItems,
        }),
        displayTitle: categoryName,
        affectedItemCount: rows.length,
        bulkAdjustmentType: adjustmentType as String,
        bulkDelta: delta,
        priceDeltaPercent: effectiveDeltaPct,
        riskLevel: riskLevel,
        riskReasonCode: riskReasonCode,
        confidence: confidence,
      ),
    );
  }

  Future<AgentTurnOutcome> _draftAddItemFromMaster({
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) async {
    final masterProductId = args['masterProductId'];
    final pricePaise = args['pricePaise'];
    final inStock = args['inStock'] ?? true;
    if (masterProductId is! String ||
        !_uuidRegex.hasMatch(masterProductId) ||
        inStock is! bool ||
        (pricePaise != null &&
            (pricePaise is! int || pricePaise <= 0 || pricePaise > 100000000))) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
    }

    // Resolve exact master product metadata so the Two-Phase Commit card NEVER
    // shows a blind preview without product name, pack size, photo, and MRP.
    MasterCatalogItem? master;
    try {
      final catalogItems = await _api.listMasterCatalog(limit: 100);
      for (final item in catalogItems) {
        if (item.id == masterProductId) {
          master = item;
          break;
        }
      }
    } on OwnerApiException {
      return const AgentUnrecognizedOutcome(reasonCode: 'READ_QUERY_FAILED');
    }

    if (master == null) {
      return const AgentUnrecognizedOutcome(reasonCode: 'NO_PRODUCT_MATCH');
    }

    final resolvedPricePaise = (pricePaise as int?) ?? master.mrpPaise;
    final exceedsMrp = resolvedPricePaise > master.mrpPaise;

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'add_item_from_master',
        arguments: Map<String, Object?>.unmodifiable({
          'masterProductId': masterProductId,
          if (pricePaise != null) 'pricePaise': pricePaise,
          'inStock': inStock,
        }),
        displayTitle: sanitizePromptText(master.nameEn),
        packSizeLabel: master.packSizeLabel.trim().isEmpty
            ? null
            : sanitizePromptText(master.packSizeLabel),
        imageUrl: master.imageUrl,
        afterPricePaise: resolvedPricePaise,
        mrpPaise: master.mrpPaise,
        afterInStock: inStock,
        riskLevel: exceedsMrp
            ? AgentActionRiskLevel.blockedAboveMrp
            : AgentActionRiskLevel.normal,
        riskReasonCode: exceedsMrp ? 'PRICE_EXCEEDS_MRP' : null,
        confidence: confidence,
      ),
    );
  }

  AgentTurnOutcome _draftUpdateStoreHours({
    required OwnerStoreProfile? storeProfile,
    required String actionId,
    required Map<String, Object?> args,
    required double confidence,
  }) {
    final dayOfWeek = args['dayOfWeek'];
    final openTime = args['openTime'];
    final closeTime = args['closeTime'];
    final isClosed = args['isClosed'] ?? false;

    final validDay = (dayOfWeek is int && dayOfWeek >= 0 && dayOfWeek <= 6) ||
        dayOfWeek == 'ALL';
    if (!validDay ||
        openTime is! String ||
        !_hhMmRegex.hasMatch(openTime) ||
        closeTime is! String ||
        !_hhMmRegex.hasMatch(closeTime) ||
        isClosed is! bool) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
    }

    if (!isClosed && openTime.compareTo(closeTime) >= 0) {
      return const AgentUnrecognizedOutcome(reasonCode: 'INVALID_ARGS');
    }

    final currentHours = storeProfile?.hours ?? StoreHours.defaultHours;
    final dayMap = currentHours.asDayMap();
    final shopName = storeProfile?.name ?? '';

    late final String dayKey;
    String? beforeRange;
    var beforeClosed = false;
    var beforeVaries = false;
    InverseMutationDraft? undoDraft;

    if (dayOfWeek == 'ALL') {
      dayKey = 'ALL';
      final mon = currentHours.mon;
      final allUniform = dayMap.values.every(
        (d) =>
            d.open == mon.open &&
            d.openTime == mon.openTime &&
            d.closeTime == mon.closeTime,
      );
      if (allUniform) {
        beforeClosed = !mon.open;
        beforeRange = mon.open ? '${mon.openTime}–${mon.closeTime}' : null;
        undoDraft = InverseMutationDraft(
          toolName: 'update_store_hours',
          arguments: Map<String, Object?>.unmodifiable({
            'dayOfWeek': 'ALL',
            'openTime': mon.openTime,
            'closeTime': mon.closeTime,
            'isClosed': !mon.open,
          }),
          displayTitle: shopName,
        );
      } else {
        beforeVaries = true;
      }
    } else {
      dayKey = _dayKeys[dayOfWeek as int];
      final existing = dayMap[dayKey]!;
      beforeClosed = !existing.open;
      beforeRange =
          existing.open ? '${existing.openTime}–${existing.closeTime}' : null;
      undoDraft = InverseMutationDraft(
        toolName: 'update_store_hours',
        arguments: Map<String, Object?>.unmodifiable({
          'dayOfWeek': dayOfWeek,
          'openTime': existing.openTime,
          'closeTime': existing.closeTime,
          'isClosed': !existing.open,
        }),
        displayTitle: shopName,
      );
    }

    return AgentProposalOutcome(
      draft: ProposedActionDraft(
        agentActionId: actionId,
        toolName: 'update_store_hours',
        arguments: Map<String, Object?>.unmodifiable({
          'dayOfWeek': dayOfWeek,
          'openTime': openTime,
          'closeTime': closeTime,
          'isClosed': isClosed,
        }),
        displayTitle: shopName,
        hoursDayKey: dayKey,
        beforeHoursRange: beforeRange,
        afterHoursRange: isClosed ? null : '$openTime–$closeTime',
        beforeHoursClosed: beforeClosed,
        beforeHoursVaries: beforeVaries,
        afterHoursClosed: isClosed,
        undoMutation: undoDraft,
        confidence: confidence,
      ),
    );
  }

  /// Phase 2 of Two-Phase Commit: sends the confirmed action to
  /// `POST /api/v1/owner/agent/execute` with `confirmedByOwner: true` and
  /// `draft.agentActionId`.
  Future<AgentExecutionOutcome> confirmProposal(
    ProposedActionDraft draft, {
    bool highRiskConfirmed = false,
  }) async {
    if (!_getFeatureFlags().aiAssistantEnabled) {
      return const AgentExecutionOutcome.failure(errorCode: 'FEATURE_DISABLED');
    }
    if (!draft.canConfirm) {
      return AgentExecutionOutcome.failure(
        errorCode: draft.riskReasonCode ?? 'PRICE_EXCEEDS_MRP',
        displayTitle: draft.displayTitle,
      );
    }
    if (draft.requiresHighRiskAck && !highRiskConfirmed) {
      return AgentExecutionOutcome.failure(
        errorCode: 'HIGH_RISK_CONFIRMATION_REQUIRED',
        displayTitle: draft.displayTitle,
      );
    }

    return _executeConfirmedMutation(
      toolName: draft.toolName,
      arguments: draft.arguments,
      agentActionId: draft.agentActionId,
      highRiskOverride: draft.requiresHighRiskAck && highRiskConfirmed,
      displayTitle: draft.displayTitle,
      undoMutation: draft.undoMutation,
    );
  }

  /// Executes the inverse mutation for the 10-second Undo snackbar using a
  /// brand-new UUID `agentActionId` and explicit `confirmedByOwner: true`.
  Future<AgentExecutionOutcome> executeUndo(
    InverseMutationDraft undoDraft,
  ) async {
    if (!_getFeatureFlags().aiAssistantEnabled) {
      return const AgentExecutionOutcome.failure(errorCode: 'FEATURE_DISABLED');
    }
    if (undoDraft.isExpired(_nowUtc())) {
      return AgentExecutionOutcome.failure(
        errorCode: 'UNDO_EXPIRED',
        displayTitle: undoDraft.displayTitle,
      );
    }

    return _executeConfirmedMutation(
      toolName: undoDraft.toolName,
      arguments: undoDraft.arguments,
      agentActionId: _generateActionId(),
      highRiskOverride: undoDraft.highRiskOverride,
      displayTitle: undoDraft.displayTitle,
      undoMutation: null,
    );
  }

  Future<AgentExecutionOutcome> _executeConfirmedMutation({
    required String toolName,
    required Map<String, Object?> arguments,
    required String agentActionId,
    required bool highRiskOverride,
    required String displayTitle,
    required InverseMutationDraft? undoMutation,
  }) async {
    final storeId = _getStoreId();
    // Flush any queued manual offline edits first so older pending mutations
    // cannot overtake or overwrite this AI-confirmed server change (M-5).
    if (_isProductMutatingTool(toolName) &&
        storeId != null &&
        storeId.isNotEmpty &&
        _onBeforeProductMutation != null) {
      try {
        await _onBeforeProductMutation(storeId);
      } catch (err) {
        _logger.warn('Pre-mutation offline queue drain failed', {
          'toolName': toolName,
          'err': err.toString(),
        });
      }
    }

    try {
      final response = await _api.executeAgentTool(
        toolName: toolName,
        arguments: arguments,
        confirmedByOwner: true,
        agentActionId: agentActionId,
        highRiskOverride: highRiskOverride,
      );

      await _applyLocalMirrorUpdate(
        toolName: toolName,
        arguments: arguments,
        responseResult: response.result,
      );
      if (_onStateMutated != null) {
        try {
          await _onStateMutated();
        } catch (err) {
          _logger.warn('Post-mutation catalog refresh failed', {
            'toolName': toolName,
            'err': err.toString(),
          });
        }
      }

      _logger.info('Owner confirmed AI agent tool executed', {
        'toolName': toolName,
        'agentActionId': agentActionId,
        'replayed': response.replayed,
      });

      final stampedUndo = undoMutation?.withExpiry(_nowUtc().add(undoWindow));

      return AgentExecutionOutcome.success(
        response: response,
        undoMutation: stampedUndo,
        displayTitle: displayTitle,
      );
    } on OwnerApiException catch (err) {
      _logger.warn('AI agent tool execution rejected or failed', {
        'toolName': toolName,
        'statusCode': err.statusCode ?? 0,
        'code':
            err.code ?? (err.isNetworkError ? 'NETWORK_ERROR' : 'API_ERROR'),
      });
      return AgentExecutionOutcome.failure(
        errorCode:
            err.code ?? (err.isNetworkError ? 'NETWORK_ERROR' : 'API_ERROR'),
        errorMessage: err.message,
        displayTitle: displayTitle,
      );
    } catch (_) {
      return AgentExecutionOutcome.failure(
        errorCode: 'UNKNOWN_ERROR',
        displayTitle: displayTitle,
      );
    }
  }

  bool _isProductMutatingTool(String toolName) {
    return toolName == 'update_item_price' ||
        toolName == 'toggle_item_stock' ||
        toolName == 'update_loose_item_price' ||
        toolName == 'bulk_adjust_category_price';
  }

  /// Mirrors confirmed server mutations into local Drift cache immediately so
  /// subsequent AI turns and the Items tab reflect the updated price/stock right away.
  Future<void> _applyLocalMirrorUpdate({
    required String toolName,
    required Map<String, Object?> arguments,
    required Map<String, dynamic> responseResult,
  }) async {
    final storeId = _getStoreId();
    if (storeId == null || storeId.isEmpty) return;

    final now = _nowUtc();
    if (toolName == 'update_item_price') {
      final id = arguments['storeProductId'] as String?;
      final pricePaise = arguments['newPricePaise'] as int?;
      if (id == null || pricePaise == null) return;
      final existing = await _db.getStoreProductById(storeId, id);
      if (existing == null) return;
      final dto = _db.decodeStoreProductRow(existing).copyWith(
            pricePaise: pricePaise,
            updatedAt: now,
          );
      await _db.upsertSingleStoreProduct(storeId, dto);
    } else if (toolName == 'update_loose_item_price') {
      final id = arguments['storeProductId'] as String?;
      final pricePaise = arguments['pricePerBaseUnitPaise'] as int?;
      final steps = (arguments['weightStepsGrams'] as List<dynamic>?)
          ?.whereType<int>()
          .toList();
      if (id == null || pricePaise == null) return;
      final existing = await _db.getStoreProductById(storeId, id);
      if (existing == null) return;
      final dto = _db.decodeStoreProductRow(existing).copyWith(
            pricePaise: pricePaise,
            weightStepsGrams: steps,
            updatedAt: now,
          );
      await _db.upsertSingleStoreProduct(storeId, dto);
    } else if (toolName == 'toggle_item_stock') {
      final rawIds = arguments['storeProductIds'] as List<dynamic>?;
      final inStock = arguments['inStock'] as bool?;
      if (rawIds == null || inStock == null) return;
      final updatedDtos = <StoreProductDto>[];
      for (final id in rawIds.whereType<String>()) {
        final existing = await _db.getStoreProductById(storeId, id);
        if (existing == null) continue;
        updatedDtos.add(
          _db.decodeStoreProductRow(existing).copyWith(
                inStock: inStock,
                updatedAt: now,
              ),
        );
      }
      if (updatedDtos.isNotEmpty) {
        await _db.upsertStoreProductsFromServer(storeId, updatedDtos);
      }
    } else if (toolName == 'bulk_adjust_category_price') {
      final rawItems = responseResult['items'] as List<dynamic>?;
      if (rawItems == null || rawItems.isEmpty) return;
      final updatedDtos = <StoreProductDto>[];
      for (final item in rawItems.whereType<Map<String, dynamic>>()) {
        final id = item['storeProductId'] as String?;
        final pricePaise = (item['pricePaise'] as num?)?.toInt();
        if (id == null || pricePaise == null || pricePaise <= 0) continue;
        final existing = await _db.getStoreProductById(storeId, id);
        if (existing == null) continue;
        updatedDtos.add(
          _db.decodeStoreProductRow(existing).copyWith(
                pricePaise: pricePaise,
                updatedAt: now,
              ),
        );
      }
      if (updatedDtos.isNotEmpty) {
        await _db.upsertStoreProductsFromServer(storeId, updatedDtos);
      }
    }
  }
}

class _ScoredRow {
  const _ScoredRow({required this.row, required this.score});

  final LocalStoreProductRow row;
  final double score;
}
