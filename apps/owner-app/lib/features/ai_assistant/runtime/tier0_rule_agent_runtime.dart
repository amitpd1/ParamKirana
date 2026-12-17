import 'agent_runtime_interfaces.dart';
import 'agent_runtime_models.dart';

/// Tier 0 Deterministic Voice-to-Action Rule Engine (0 MB download, zero LLM).
///
/// Works on every Android device including 2 GB RAM handsets (Spec 04 Section 2).
/// Supports common English & Kanglish kirana commands:
/// - Price edit: "Tata salt 28 rupees", "Tata salt 1 kg make it ₹28.50"
/// - Stock toggle: "Nandini milk out of stock", "Nandini milk back in stock"
/// - Store status: "close shop", "open shop"
/// - Read-only queries: "out of stock items", "today's sales", "store hours"
///
/// Hard-blocks forbidden capabilities (UPI, auth/staff, store deletion, live orders, PII).
class Tier0RuleAgentRuntime implements AgentRuntime {
  const Tier0RuleAgentRuntime();

  @override
  String get runtimeName => 'tier0_deterministic_rules';

  @override
  AiDeviceTier get supportedTier => AiDeviceTier.tier0RuleOnly;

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

  static const Set<String> _fillerWords = {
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
    'packet',
    'pack',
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
  };

  static final List<_BlockedPattern> _blockedPatterns = [
    _BlockedPattern(
      capability: 'update_upi_id',
      regex: RegExp(
        r'\b(upi|vpa|bank|payout|payee|ifsc|account\s+number|payment\s+details?)\b',
        caseSensitive: false,
      ),
    ),
    _BlockedPattern(
      capability: 'change_owner_phone',
      regex: RegExp(
        r'\b(owner\s+phone|my\s+phone|login\s+phone|change\s+number|otp|password|staff\s+role|staff\s+permission)\b',
        caseSensitive: false,
      ),
    ),
    _BlockedPattern(
      capability: 'delete_store',
      regex: RegExp(
        r'\b(delete|suspend|remove)\s+(?:(?:my|the|this|all)\s+)*(shop|store|account|customers?\s+data|customers?)\b',
        caseSensitive: false,
      ),
    ),
    _BlockedPattern(
      capability: 'accept_order',
      regex: RegExp(
        r'\b(accept|reject|cancel|deliver|edit|modify)\s+(?:(?:the|this|latest|new|current|all|incoming)\s+)*orders?\b',
        caseSensitive: false,
      ),
    ),
    _BlockedPattern(
      capability: 'export_customer_pii',
      regex: RegExp(
        r'\b(export|download|share|list|show|give|send)\s+(?:(?:all|my|the)\s+)*customers?\s+(phones?|numbers?|addresses?|data|pii|details?)\b',
        caseSensitive: false,
      ),
    ),
  ];

  static final RegExp _outOfStockRegex = RegExp(
    r'\b(out\s+of\s+stock|no\s+stock|unavailable|not\s+available|sold\s+out|finished|khatam|stock\s+illa)\b',
    caseSensitive: false,
  );

  static final RegExp _inStockRegex = RegExp(
    r'\b(back\s+in\s+stock|in\s+stock|available\s+now|stock\s+available|restock|available)\b',
    caseSensitive: false,
  );

  static final RegExp _listOutOfStockRegex = RegExp(
    r'^(?:please\s+)?(?:list|show|what|which|check|tell|see)\b.*\b(out\s+of\s+stock|unavailable|finished)\b|^(?:all\s+)?(out\s+of\s+stock|unavailable)\s+(?:items?|list)\s*$',
    caseSensitive: false,
  );

  static final RegExp _dailySummaryRegex = RegExp(
    r'\b(today.?s?\s+(sales?|summary|orders?|revenue|collection)|daily\s+summary|how\s+many\s+orders\s+today)\b',
    caseSensitive: false,
  );

  static final RegExp _storeHoursRegex = RegExp(
    r'\b(store\s+hours?|shop\s+hours?|shop\s+timings?|opening\s+time|closing\s+time)\b',
    caseSensitive: false,
  );

  static final RegExp _closeShopRegex = RegExp(
    r'^(please\s+)?(close|pause|turn\s+off|stop)\s+(the\s+|my\s+)?(shop|store)(\s+now|\s+for\s+orders)?$|^(shop|store)\s+closed$',
    caseSensitive: false,
  );

  static final RegExp _openShopRegex = RegExp(
    r'^(please\s+)?(open|reopen|start|turn\s+on)\s+(the\s+|my\s+)?(shop|store)(\s+now|\s+for\s+orders)?$|^(shop|store)\s+open$',
    caseSensitive: false,
  );

  /// Relative price adjustments (e.g. "reduce Tata salt by 5 rupees" or "5% off") are
  /// NOT absolute price assignments and must never be misread as setting the price to ₹5.
  static final RegExp _relativeDeltaRegex = RegExp(
    r'(?:%|\b(?:reduce|decrease|increase|raise|lower|discount|off)\b|\bby\s*(?:₹|rs\.?|inr)?\s*\d)',
    caseSensitive: false,
  );

  /// Negative number / negative currency amount (e.g. "-28 rupees", "₹-10").
  static final RegExp _negativePriceRegex = RegExp(
    r'(?:(?:₹|rs\.?|inr)\s*-\s*\d|(?<!\w)-\s*\d+(?:,\d+)*(?:\.\d+)?)',
    caseSensitive: false,
  );

  /// Excessive decimal precision (>2 decimal places like "28.505").
  static final RegExp _overPreciseDecimalRegex = RegExp(r'\d+\.\d{3,}');

  /// Matches currency-tagged prices including Indian comma grouping:
  /// "₹28", "₹1,200", "₹1,25,000.50", "rs 28.50", "28 rupees", "1,200 rupees".
  static final RegExp _currencyPriceRegex = RegExp(
    r'(?:(?:₹|(?<![a-zA-Z])(?:rs\.?|inr))\s*(\d+(?:,\d+)*(?:\.\d{1,2})?)(?![\d.,])|(?<![\d.,-])(\d+(?:,\d+)*(?:\.\d{1,2})?)\s*(?:rupees?|rs\.?|inr)(?![a-zA-Z]))',
    caseSensitive: false,
  );

  /// Matches unit-qualified pack quantities ("1 kg", "500 ml", "250 g") so they are
  /// never mistaken for a bare trailing price.
  static final RegExp _unitQualifiedNumberRegex = RegExp(
    r'(?<![\d.,-])\d+(?:\.\d+)?\s*(?:kg|g|gm|gms|gram|grams|ml|l|ltr|litre|litres|pcs|pc|pack|packs)\b',
    caseSensitive: false,
  );

  /// Matches a bare trailing price (e.g. "Tata salt 28", "Tata salt 1 kg 29.50").
  static final RegExp _trailingPriceRegex = RegExp(
    r'(?:^|\s)(\d+(?:,\d+)*(?:\.\d{1,2})?)\s*$',
  );

  /// Reusable pre-check for hard-blocked capabilities (Spec 04 Section 4.3).
  static AgentBlockedIntent? detectBlockedIntent(String cleanedUtterance) {
    for (final blocked in _blockedPatterns) {
      if (blocked.regex.hasMatch(cleanedUtterance)) {
        return AgentBlockedIntent(
          reasonCode: 'TOOL_FORBIDDEN',
          attemptedCapability: blocked.capability,
        );
      }
    }
    return null;
  }

  @override
  Future<AgentRuntimeResult> interpret({
    required String utterance,
    required AgentGroundingContext context,
  }) async {
    final cleaned = sanitizePromptText(utterance);
    if (cleaned.isEmpty) {
      return const AgentUnrecognizedIntent(reasonCode: 'EMPTY_UTTERANCE');
    }

    // 1. Hard-blocked capability guard (always evaluated first).
    final blocked = detectBlockedIntent(cleaned);
    if (blocked != null) {
      return blocked;
    }

    // 2. Store open/close toggle.
    if (_closeShopRegex.hasMatch(cleaned)) {
      return const AgentToolCallProposal(
        toolName: 'toggle_store_open_status',
        arguments: {'isOpenNow': false},
        isMutating: true,
        confidence: 0.95,
        reasoning: 'Deterministic store close command',
      );
    }
    if (_openShopRegex.hasMatch(cleaned)) {
      return const AgentToolCallProposal(
        toolName: 'toggle_store_open_status',
        arguments: {'isOpenNow': true},
        isMutating: true,
        confidence: 0.95,
        reasoning: 'Deterministic store open command',
      );
    }

    // 3. Read-only queries (anchored so "Mark all Nandini milk out of stock" stays a mutation).
    if (_listOutOfStockRegex.hasMatch(cleaned)) {
      return const AgentToolCallProposal(
        toolName: 'list_out_of_stock_items',
        arguments: {'limit': 50},
        isMutating: false,
        confidence: 0.92,
        reasoning: 'Deterministic out-of-stock list query',
      );
    }
    if (_dailySummaryRegex.hasMatch(cleaned)) {
      return const AgentToolCallProposal(
        toolName: 'get_daily_summary',
        arguments: {},
        isMutating: false,
        confidence: 0.92,
        reasoning: 'Deterministic daily summary query',
      );
    }
    if (_storeHoursRegex.hasMatch(cleaned)) {
      return const AgentToolCallProposal(
        toolName: 'get_store_hours',
        arguments: {},
        isMutating: false,
        confidence: 0.90,
        reasoning: 'Deterministic store hours query',
      );
    }

    // 4. Stock toggle ("Nandini milk out of stock" / "Mark Nandini milk available").
    if (_outOfStockRegex.hasMatch(cleaned)) {
      final itemQuery = cleaned.replaceAll(_outOfStockRegex, ' ');
      return _buildStockProposal(
        itemQuery: itemQuery,
        inStock: false,
        context: context,
        originalUtterance: cleaned,
      );
    }
    if (_inStockRegex.hasMatch(cleaned)) {
      final itemQuery = cleaned.replaceAll(_inStockRegex, ' ');
      return _buildStockProposal(
        itemQuery: itemQuery,
        inStock: true,
        context: context,
        originalUtterance: cleaned,
      );
    }

    // 5. Price update ("Tata salt 28 rupees", "Tata salt 1 kg make it ₹28.50", "Fortune oil ₹1,200").
    final priceExtraction = _extractPricePaise(cleaned);
    if (priceExtraction != null) {
      if (priceExtraction.errorCode != null) {
        return AgentUnrecognizedIntent(
          reasonCode: priceExtraction.errorCode!,
          originalUtterance: cleaned,
        );
      }
      final pricePaise = priceExtraction.pricePaise!;
      if (pricePaise <= 0) {
        return AgentUnrecognizedIntent(
          reasonCode: 'INVALID_PRICE',
          originalUtterance: cleaned,
        );
      }
      final matchResult = _findBestProductMatch(
        query: priceExtraction.remainingQuery,
        candidates: context.boundedProducts,
      );
      if (matchResult.errorCode != null || matchResult.match == null) {
        return AgentUnrecognizedIntent(
          reasonCode: matchResult.errorCode ?? 'NO_PRODUCT_MATCH',
          originalUtterance: cleaned,
        );
      }
      final best = matchResult.match!;
      return AgentToolCallProposal(
        toolName: 'update_item_price',
        arguments: {
          'storeProductId': best.candidate.storeProductId,
          'newPricePaise': pricePaise,
        },
        isMutating: true,
        confidence: best.score,
        matchedProduct: best.candidate,
        reasoning: 'Deterministic price update match',
      );
    }

    return AgentUnrecognizedIntent(
      reasonCode: 'UNRECOGNIZED_INTENT',
      originalUtterance: cleaned,
    );
  }

  AgentRuntimeResult _buildStockProposal({
    required String itemQuery,
    required bool inStock,
    required AgentGroundingContext context,
    required String originalUtterance,
  }) {
    final matchResult = _findBestProductMatch(
      query: itemQuery,
      candidates: context.boundedProducts,
    );
    if (matchResult.errorCode != null || matchResult.match == null) {
      return AgentUnrecognizedIntent(
        reasonCode: matchResult.errorCode ?? 'NO_PRODUCT_MATCH',
        originalUtterance: originalUtterance,
      );
    }
    final best = matchResult.match!;
    return AgentToolCallProposal(
      toolName: 'toggle_item_stock',
      arguments: {
        'storeProductIds': [best.candidate.storeProductId],
        'inStock': inStock,
      },
      isMutating: true,
      confidence: best.score,
      matchedProduct: best.candidate,
      reasoning: 'Deterministic stock toggle match',
    );
  }

  _PriceExtractionResult? _extractPricePaise(String text) {
    // Reject relative deltas like "Reduce Tata salt by 5 rupees" or "5% off".
    if (_relativeDeltaRegex.hasMatch(text)) {
      return const _PriceExtractionResult.error('UNSUPPORTED_RELATIVE_DELTA');
    }
    if (_negativePriceRegex.hasMatch(text) ||
        _overPreciseDecimalRegex.hasMatch(text)) {
      return const _PriceExtractionResult.error('INVALID_PRICE');
    }

    final currencyMatches = _currencyPriceRegex.allMatches(text).toList();
    if (currencyMatches.isNotEmpty) {
      final last = currencyMatches.last;
      final rawNumber = last.group(1) ?? last.group(2);
      final paise = _parseRupeesToPaise(rawNumber);
      if (paise == null) {
        return const _PriceExtractionResult.error('INVALID_PRICE');
      }
      final remaining =
          '${text.substring(0, last.start)} ${text.substring(last.end)}';
      return _PriceExtractionResult.ok(
        pricePaise: paise,
        remainingQuery: remaining,
      );
    }

    // Mask unit-qualified quantities (like "1 kg" or "500 g") with same-length spaces
    // so match indices remain aligned with the original string.
    final masked = text.replaceAllMapped(
      _unitQualifiedNumberRegex,
      (m) => ' ' * (m.end - m.start),
    );
    final trailingMatch = _trailingPriceRegex.firstMatch(masked.trimRight());
    if (trailingMatch != null) {
      final rawNumber = trailingMatch.group(1);
      final paise = _parseRupeesToPaise(rawNumber);
      if (paise == null) {
        return const _PriceExtractionResult.error('INVALID_PRICE');
      }
      final numStart = trailingMatch.start +
          trailingMatch.group(0)!.lastIndexOf(rawNumber!);
      final numEnd = numStart + rawNumber.length;
      final remaining =
          '${text.substring(0, numStart)} ${text.substring(numEnd)}';
      if (remaining.trim().isEmpty) return null;
      return _PriceExtractionResult.ok(
        pricePaise: paise,
        remainingQuery: remaining,
      );
    }
    return null;
  }

  int? _parseRupeesToPaise(String? raw) {
    if (raw == null || raw.isEmpty) return null;
    final normalized = raw.replaceAll(',', '');
    if (!RegExp(r'^\d+(?:\.\d{1,2})?$').hasMatch(normalized)) {
      return null;
    }
    final parsed = double.tryParse(normalized);
    if (parsed == null || !parsed.isFinite) return null;
    final paise = (parsed * 100).round();
    if (paise > 100000000) return null;
    return paise;
  }

  _ProductMatchOutcome _findBestProductMatch({
    required String query,
    required List<GroundedProductCandidate> candidates,
  }) {
    if (candidates.isEmpty) {
      return const _ProductMatchOutcome.error('NO_PRODUCT_MATCH');
    }
    final queryTokens = _tokenizeAndExpand(query);
    if (queryTokens.isEmpty) {
      return const _ProductMatchOutcome.error('NO_PRODUCT_MATCH');
    }

    _ScoredCandidate? best;
    _ScoredCandidate? secondBest;
    for (final candidate in candidates) {
      final candidateText = [
        candidate.nameEn,
        candidate.nameKn ?? '',
        candidate.brand ?? '',
        candidate.packSizeLabel ?? '',
      ].join(' ');
      final candidateTokens = _tokenizeAndExpand(candidateText);
      if (candidateTokens.isEmpty) continue;

      var matchedQueryTokens = 0.0;
      for (final qToken in queryTokens) {
        if (candidateTokens.contains(qToken)) {
          matchedQueryTokens += 1.0;
        } else if (candidateTokens.any(
          (c) =>
              (c.length >= 3 && qToken.length >= 3) &&
              (c.startsWith(qToken) || qToken.startsWith(c)),
        )) {
          matchedQueryTokens += 0.75;
        }
      }

      if (matchedQueryTokens <= 0) continue;

      final queryCoverage = matchedQueryTokens / queryTokens.length;
      final candidateCoverage =
          (matchedQueryTokens / candidateTokens.length).clamp(0.0, 1.0);
      final score = (queryCoverage * 0.75) + (candidateCoverage * 0.25);

      final scored = _ScoredCandidate(candidate: candidate, score: score);
      if (best == null || scored.score > best.score) {
        secondBest = best;
        best = scored;
      } else if (secondBest == null || scored.score > secondBest.score) {
        secondBest = scored;
      }
    }

    if (best == null || best.score < 0.40) {
      return const _ProductMatchOutcome.error('NO_PRODUCT_MATCH');
    }
    if (secondBest != null && (best.score - secondBest.score) < 0.08) {
      return const _ProductMatchOutcome.error('AMBIGUOUS_PRODUCT_MATCH');
    }
    return _ProductMatchOutcome.matched(best);
  }

  Set<String> _tokenizeAndExpand(String text) {
    final normalized = text
        .toLowerCase()
        .replaceAll(RegExp(r'[^a-z0-9\u0C80-\u0CFF]+'), ' ')
        .trim();
    if (normalized.isEmpty) return const {};

    final tokens = <String>{};
    for (final raw in normalized.split(RegExp(r'\s+'))) {
      if (raw.isEmpty || _fillerWords.contains(raw)) continue;
      tokens.add(raw);
      final synonym = _kanglishSynonyms[raw];
      if (synonym != null) {
        tokens.addAll(synonym.split(' '));
      }
    }
    return tokens;
  }

  @override
  Future<void> dispose() async {}
}

class _BlockedPattern {
  const _BlockedPattern({
    required this.capability,
    required this.regex,
  });

  final String capability;
  final RegExp regex;
}

class _PriceExtractionResult {
  const _PriceExtractionResult.ok({
    required int this.pricePaise,
    required this.remainingQuery,
  }) : errorCode = null;

  const _PriceExtractionResult.error(String this.errorCode)
      : pricePaise = null,
        remainingQuery = '';

  final int? pricePaise;
  final String remainingQuery;
  final String? errorCode;
}

class _ScoredCandidate {
  const _ScoredCandidate({
    required this.candidate,
    required this.score,
  });

  final GroundedProductCandidate candidate;
  final double score;
}

class _ProductMatchOutcome {
  const _ProductMatchOutcome.matched(this.match) : errorCode = null;
  const _ProductMatchOutcome.error(this.errorCode) : match = null;

  final _ScoredCandidate? match;
  final String? errorCode;
}
