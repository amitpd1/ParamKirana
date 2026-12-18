import 'package:flutter/foundation.dart';

import '../../core/models/owner_models.dart';

/// Risk classification for a Two-Phase Commit mutating AI proposal (Spec 04 §5).
enum AgentActionRiskLevel {
  normal,
  highRiskWarning,
  blockedAboveMrp,
}

/// Inverse mutation payload for the 10-second Undo snackbar after execution.
@immutable
class InverseMutationDraft {
  const InverseMutationDraft({
    required this.toolName,
    required this.arguments,
    required this.displayTitle,
    this.highRiskOverride = false,
    this.expiresAtUtc,
  });

  final String toolName;
  final Map<String, Object?> arguments;
  final String displayTitle;
  final bool highRiskOverride;
  final DateTime? expiresAtUtc;

  bool isExpired([DateTime? nowUtc]) {
    final expiry = expiresAtUtc;
    if (expiry == null) return false;
    final current = (nowUtc ?? DateTime.now()).toUtc();
    return current.isAfter(expiry);
  }

  InverseMutationDraft withExpiry(DateTime expiresAtUtc) {
    return InverseMutationDraft(
      toolName: toolName,
      arguments: arguments,
      displayTitle: displayTitle,
      highRiskOverride: highRiskOverride,
      expiresAtUtc: expiresAtUtc.toUtc(),
    );
  }
}

/// Local Before -> After draft presented inside [ActionProposalCard].
///
/// Mutating tool calls NEVER execute automatically; they are converted into this
/// draft first and require explicit owner tap (`confirmedByOwner: true`).
@immutable
class ProposedActionDraft {
  const ProposedActionDraft({
    required this.agentActionId,
    required this.toolName,
    required this.arguments,
    required this.displayTitle,
    this.packSizeLabel,
    this.imageUrl,
    this.storeProductId,
    this.beforePricePaise,
    this.afterPricePaise,
    this.mrpPaise,
    this.beforeInStock,
    this.afterInStock,
    this.beforeStoreOpen,
    this.afterStoreOpen,
    this.hoursDayKey,
    this.beforeHoursRange,
    this.afterHoursRange,
    this.beforeHoursClosed = false,
    this.beforeHoursVaries = false,
    this.afterHoursClosed = false,
    this.beforeWeightStepsGrams,
    this.afterWeightStepsGrams,
    this.bulkAdjustmentType,
    this.bulkDelta,
    this.affectedItemCount = 1,
    this.priceDeltaPercent,
    this.riskLevel = AgentActionRiskLevel.normal,
    this.riskReasonCode,
    this.undoMutation,
    this.confidence = 1.0,
  });

  final String agentActionId;
  final String toolName;
  final Map<String, Object?> arguments;
  final String displayTitle;
  final String? packSizeLabel;
  final String? imageUrl;
  final String? storeProductId;
  final int? beforePricePaise;
  final int? afterPricePaise;
  final int? mrpPaise;
  final bool? beforeInStock;
  final bool? afterInStock;
  final bool? beforeStoreOpen;
  final bool? afterStoreOpen;

  /// `'ALL'`, `'sun'`, `'mon'`, `'tue'`, `'wed'`, `'thu'`, `'fri'`, `'sat'`.
  final String? hoursDayKey;
  final String? beforeHoursRange;
  final String? afterHoursRange;
  final bool beforeHoursClosed;
  final bool beforeHoursVaries;
  final bool afterHoursClosed;

  final List<int>? beforeWeightStepsGrams;
  final List<int>? afterWeightStepsGrams;
  final String? bulkAdjustmentType;
  final num? bulkDelta;
  final int affectedItemCount;
  final double? priceDeltaPercent;
  final AgentActionRiskLevel riskLevel;
  final String? riskReasonCode;
  final InverseMutationDraft? undoMutation;
  final double confidence;

  bool get canConfirm => riskLevel != AgentActionRiskLevel.blockedAboveMrp;
  bool get requiresHighRiskAck =>
      riskLevel == AgentActionRiskLevel.highRiskWarning;

  bool get hasWeightStepsChange {
    final before = beforeWeightStepsGrams;
    final after = afterWeightStepsGrams;
    if (before == null || after == null) return false;
    return !listEquals(before, after);
  }

  ProposedActionDraft copyWithRisk({
    required AgentActionRiskLevel riskLevel,
    String? riskReasonCode,
  }) {
    return ProposedActionDraft(
      agentActionId: agentActionId,
      toolName: toolName,
      arguments: arguments,
      displayTitle: displayTitle,
      packSizeLabel: packSizeLabel,
      imageUrl: imageUrl,
      storeProductId: storeProductId,
      beforePricePaise: beforePricePaise,
      afterPricePaise: afterPricePaise,
      mrpPaise: mrpPaise,
      beforeInStock: beforeInStock,
      afterInStock: afterInStock,
      beforeStoreOpen: beforeStoreOpen,
      afterStoreOpen: afterStoreOpen,
      hoursDayKey: hoursDayKey,
      beforeHoursRange: beforeHoursRange,
      afterHoursRange: afterHoursRange,
      beforeHoursClosed: beforeHoursClosed,
      beforeHoursVaries: beforeHoursVaries,
      afterHoursClosed: afterHoursClosed,
      beforeWeightStepsGrams: beforeWeightStepsGrams,
      afterWeightStepsGrams: afterWeightStepsGrams,
      bulkAdjustmentType: bulkAdjustmentType,
      bulkDelta: bulkDelta,
      affectedItemCount: affectedItemCount,
      priceDeltaPercent: priceDeltaPercent,
      riskLevel: riskLevel,
      riskReasonCode: riskReasonCode ?? this.riskReasonCode,
      undoMutation: undoMutation,
      confidence: confidence,
    );
  }
}

/// Structured read-only answer kinds (rendered with localized strings in UI).
enum AgentReadAnswerKind {
  outOfStockItems,
  storeItemMatches,
  masterCatalogMatches,
  storeHours,
  dailySummary,
}

@immutable
class AgentReadProductSummary {
  const AgentReadProductSummary({
    required this.name,
    this.packSizeLabel,
    required this.pricePaise,
    required this.mrpPaise,
    required this.inStock,
  });

  final String name;
  final String? packSizeLabel;
  final int pricePaise;
  final int mrpPaise;
  final bool inStock;
}

/// Sealed outcome returned by [AgentOrchestrator.processUtterance].
sealed class AgentTurnOutcome {
  const AgentTurnOutcome();
}

@immutable
class AgentFeatureDisabledOutcome extends AgentTurnOutcome {
  const AgentFeatureDisabledOutcome();
}

@immutable
class AgentReadAnswerOutcome extends AgentTurnOutcome {
  const AgentReadAnswerOutcome({
    required this.kind,
    this.products = const [],
    this.storeHours,
    this.storeIsOpenNow,
    this.dailySummary,
    this.query,
  });

  final AgentReadAnswerKind kind;
  final List<AgentReadProductSummary> products;
  final StoreHours? storeHours;
  final bool? storeIsOpenNow;
  final TodayStoreSummary? dailySummary;
  final String? query;
}

@immutable
class AgentProposalOutcome extends AgentTurnOutcome {
  const AgentProposalOutcome({required this.draft});

  final ProposedActionDraft draft;
}

@immutable
class AgentBlockedOutcome extends AgentTurnOutcome {
  const AgentBlockedOutcome({
    required this.reasonCode,
    this.attemptedCapability,
  });

  final String reasonCode;
  final String? attemptedCapability;
}

@immutable
class AgentUnrecognizedOutcome extends AgentTurnOutcome {
  const AgentUnrecognizedOutcome({required this.reasonCode});

  final String reasonCode;
}

/// Outcome of confirming a [ProposedActionDraft] or executing an Undo mutation.
@immutable
class AgentExecutionOutcome {
  const AgentExecutionOutcome.success({
    required AgentExecuteResponseDto this.response,
    this.undoMutation,
    required this.displayTitle,
  })  : isSuccess = true,
        errorCode = null,
        errorMessage = null;

  const AgentExecutionOutcome.failure({
    required String this.errorCode,
    this.errorMessage,
    this.displayTitle = '',
  })  : isSuccess = false,
        response = null,
        undoMutation = null;

  final bool isSuccess;
  final AgentExecuteResponseDto? response;
  final InverseMutationDraft? undoMutation;
  final String displayTitle;
  final String? errorCode;
  final String? errorMessage;
}
