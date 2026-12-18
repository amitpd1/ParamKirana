import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/feature_flags.dart';
import '../../core/providers/app_providers.dart';
import 'agent_orchestrator.dart';
import 'agent_proposal_models.dart';
import 'runtime/agent_runtime_interfaces.dart';
import 'runtime/agent_runtime_models.dart';
import 'runtime/ai_runtime_providers.dart';

@immutable
class AiAssistantState {
  const AiAssistantState({
    this.isListening = false,
    this.isProcessing = false,
    this.isExecuting = false,
    this.liveTranscript = '',
    this.lastUtterance = '',
    this.lastOutcome,
    this.highRiskAcknowledged = false,
    this.errorCode,
    this.errorMessage,
    this.pendingUndo,
    this.lastSuccessTitle,
  });

  final bool isListening;
  final bool isProcessing;
  final bool isExecuting;
  final String liveTranscript;
  final String lastUtterance;
  final AgentTurnOutcome? lastOutcome;
  final bool highRiskAcknowledged;
  final String? errorCode;
  final String? errorMessage;
  final InverseMutationDraft? pendingUndo;
  final String? lastSuccessTitle;

  ProposedActionDraft? get activeProposal {
    final outcome = lastOutcome;
    return outcome is AgentProposalOutcome ? outcome.draft : null;
  }

  AiAssistantState copyWith({
    bool? isListening,
    bool? isProcessing,
    bool? isExecuting,
    String? liveTranscript,
    String? lastUtterance,
    AgentTurnOutcome? lastOutcome,
    bool clearOutcome = false,
    bool? highRiskAcknowledged,
    String? errorCode,
    String? errorMessage,
    bool clearError = false,
    InverseMutationDraft? pendingUndo,
    bool clearPendingUndo = false,
    String? lastSuccessTitle,
    bool clearSuccess = false,
  }) {
    return AiAssistantState(
      isListening: isListening ?? this.isListening,
      isProcessing: isProcessing ?? this.isProcessing,
      isExecuting: isExecuting ?? this.isExecuting,
      liveTranscript: liveTranscript ?? this.liveTranscript,
      lastUtterance: lastUtterance ?? this.lastUtterance,
      lastOutcome: clearOutcome ? null : (lastOutcome ?? this.lastOutcome),
      highRiskAcknowledged: highRiskAcknowledged ?? this.highRiskAcknowledged,
      errorCode: clearError ? null : (errorCode ?? this.errorCode),
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      pendingUndo:
          clearPendingUndo ? null : (pendingUndo ?? this.pendingUndo),
      lastSuccessTitle:
          clearSuccess ? null : (lastSuccessTitle ?? this.lastSuccessTitle),
    );
  }
}

class AiAssistantController extends StateNotifier<AiAssistantState> {
  AiAssistantController({
    required AgentOrchestrator orchestrator,
    required SpeechInputEngine speechEngine,
    required String Function() getLocaleCode,
    required OwnerFeatureFlags Function() getFeatureFlags,
  })  : _orchestrator = orchestrator,
        _speechEngine = speechEngine,
        _getLocaleCode = getLocaleCode,
        _getFeatureFlags = getFeatureFlags,
        super(const AiAssistantState());

  final AgentOrchestrator _orchestrator;
  final SpeechInputEngine _speechEngine;
  final String Function() _getLocaleCode;
  final OwnerFeatureFlags Function() _getFeatureFlags;

  StreamSubscription<SpeechTranscript>? _speechSub;

  Future<void> submitUtterance(String rawUtterance) async {
    final trimmed = rawUtterance.trim();
    if (trimmed.isEmpty || state.isProcessing || state.isExecuting) {
      return;
    }

    state = state.copyWith(
      isProcessing: true,
      lastUtterance: trimmed,
      highRiskAcknowledged: false,
      clearError: true,
      clearSuccess: true,
    );

    try {
      final outcome = await _orchestrator.processUtterance(trimmed);
      if (!mounted) return;
      state = state.copyWith(
        isProcessing: false,
        lastOutcome: outcome,
        highRiskAcknowledged: false,
      );
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        isProcessing: false,
        errorCode: 'UNKNOWN_ERROR',
      );
    }
  }

  Future<void> toggleVoiceListening() async {
    if (state.isListening) {
      await stopVoiceListening();
      return;
    }

    if (state.isProcessing || state.isExecuting) {
      return;
    }

    if (!_getFeatureFlags().aiAssistantEnabled) {
      state = state.copyWith(
        errorCode: 'FEATURE_DISABLED',
        errorMessage: null,
      );
      return;
    }

    final locale = _getLocaleCode() == 'kn' ? 'kn-IN' : 'en-IN';
    if (!_speechEngine.isOfflineAvailable) {
      state = state.copyWith(
        errorCode: 'SPEECH_UNAVAILABLE',
        errorMessage: null,
      );
      return;
    }

    await _speechSub?.cancel();
    _speechSub = _speechEngine.transcripts.listen(
      (transcript) {
        if (!mounted) return;
        state = state.copyWith(liveTranscript: transcript.text);
        if (transcript.isFinal && transcript.text.trim().isNotEmpty) {
          unawaited(stopVoiceListening());
          unawaited(submitUtterance(transcript.text));
        }
      },
      onError: (_) {
        if (!mounted) return;
        state = state.copyWith(
          isListening: false,
          errorCode: 'SPEECH_UNAVAILABLE',
        );
      },
      onDone: () {
        if (!mounted) return;
        if (state.isListening) {
          state = state.copyWith(isListening: false);
        }
      },
    );

    var started = false;
    try {
      started = await _speechEngine.startListening(locale: locale);
    } catch (_) {
      started = false;
    }
    if (!mounted) {
      await _speechSub?.cancel();
      _speechSub = null;
      return;
    }
    if (!started) {
      await _speechSub?.cancel();
      _speechSub = null;
      state = state.copyWith(
        isListening: false,
        errorCode: 'SPEECH_UNAVAILABLE',
        errorMessage: null,
      );
      return;
    }

    state = state.copyWith(
      isListening: true,
      liveTranscript: '',
      clearError: true,
    );
  }

  /// Stops any active offline voice capture (called on sheet dismiss / flag flip).
  Future<void> stopVoiceListening() async {
    final hadSub = _speechSub != null;
    await _speechSub?.cancel();
    _speechSub = null;
    if (hadSub || (mounted && state.isListening)) {
      try {
        await _speechEngine.stopListening();
      } catch (_) {
        // Ignore platform stop errors when sheet is tearing down.
      }
    }
    if (mounted && state.isListening) {
      state = state.copyWith(isListening: false);
    }
  }

  void setHighRiskAcknowledged(bool value) {
    state = state.copyWith(highRiskAcknowledged: value, clearError: true);
  }

  /// Cancels the active proposal without making ANY API calls.
  void cancelProposal() {
    state = state.copyWith(
      clearOutcome: true,
      highRiskAcknowledged: false,
      clearError: true,
    );
  }

  /// Confirms and executes the active proposal (Phase 2 of Two-Phase Commit).
  Future<AgentExecutionOutcome?> confirmActiveProposal() async {
    final proposal = state.activeProposal;
    if (proposal == null || state.isExecuting) {
      return null;
    }

    state = state.copyWith(isExecuting: true, clearError: true);
    final outcome = await _orchestrator.confirmProposal(
      proposal,
      highRiskConfirmed: state.highRiskAcknowledged,
    );
    if (!mounted) return outcome;

    if (outcome.isSuccess) {
      state = state.copyWith(
        isExecuting: false,
        clearOutcome: true,
        highRiskAcknowledged: false,
        pendingUndo: outcome.undoMutation,
        clearPendingUndo: outcome.undoMutation == null,
        lastSuccessTitle: outcome.displayTitle,
      );
    } else if (outcome.errorCode == 'HIGH_RISK_CONFIRMATION_REQUIRED' &&
        !proposal.requiresHighRiskAck) {
      // Stale local Drift price triggered server 422 high-risk check: promote the
      // active card so the owner sees the red warning & confirmation checkbox.
      state = state.copyWith(
        isExecuting: false,
        lastOutcome: AgentProposalOutcome(
          draft: proposal.copyWithRisk(
            riskLevel: AgentActionRiskLevel.highRiskWarning,
            riskReasonCode: 'HIGH_RISK_CONFIRMATION_REQUIRED',
          ),
        ),
        highRiskAcknowledged: false,
        errorCode: outcome.errorCode,
        errorMessage: outcome.errorMessage,
      );
    } else {
      state = state.copyWith(
        isExecuting: false,
        errorCode: outcome.errorCode,
        errorMessage: outcome.errorMessage,
      );
    }
    return outcome;
  }

  /// Executes a specific [InverseMutationDraft] bound to a 10-second Undo snackbar.
  Future<AgentExecutionOutcome?> executeUndoDraft(
    InverseMutationDraft undoDraft,
  ) async {
    if (state.isExecuting) {
      return null;
    }

    state = state.copyWith(isExecuting: true, clearError: true);
    final outcome = await _orchestrator.executeUndo(undoDraft);
    if (!mounted) return outcome;

    final isSamePending = identical(state.pendingUndo, undoDraft);
    if (outcome.isSuccess) {
      state = state.copyWith(
        isExecuting: false,
        clearPendingUndo: isSamePending,
        clearSuccess: true,
      );
    } else {
      state = state.copyWith(
        isExecuting: false,
        clearPendingUndo:
            isSamePending && outcome.errorCode == 'UNDO_EXPIRED',
        errorCode: outcome.errorCode,
        errorMessage: outcome.errorMessage,
      );
    }
    return outcome;
  }

  void clearPendingUndoIfMatches(InverseMutationDraft undoDraft) {
    if (!mounted) return;
    if (identical(state.pendingUndo, undoDraft)) {
      state = state.copyWith(clearPendingUndo: true);
    }
  }

  void reset() {
    unawaited(stopVoiceListening());
    if (mounted) {
      state = const AiAssistantState();
    }
  }

  @override
  void dispose() {
    unawaited(_speechSub?.cancel() ?? Future<void>.value());
    unawaited(_speechEngine.cancel());
    super.dispose();
  }
}

final agentOrchestratorProvider = Provider<AgentOrchestrator>((ref) {
  return AgentOrchestrator(
    database: ref.watch(ownerDatabaseProvider),
    api: ref.watch(ownerApiProvider),
    runtime: ref.watch(agentRuntimeProvider),
    logger: ref.watch(safeLoggerProvider),
    getStoreId: () {
      final auth = ref.read(authControllerProvider);
      return auth.storeOverview?.store.id ?? auth.session?.user.storeId;
    },
    getStoreProfile: () => ref.read(authControllerProvider).storeOverview?.store,
    getFeatureFlags: () => ref.read(featureFlagsProvider),
    onBeforeProductMutation: (storeId) async {
      await ref.read(offlineSyncEngineProvider).drainMutationQueue(storeId);
    },
    onStateMutated: () async {
      await ref.read(itemsControllerProvider.notifier).refreshFromServer();
      await ref.read(authControllerProvider.notifier).refreshStoreOverview();
    },
  );
});

/// Scoped to the active authenticated store and `ai_assistant_enabled` flag.
///
/// Automatically disposes and resets whenever the owner logs out, switches
/// stores, or the kill switch flips to `false` (prevents cross-tenant leakage).
final aiAssistantControllerProvider =
    StateNotifierProvider<AiAssistantController, AiAssistantState>((ref) {
  ref.watch(
    authControllerProvider.select(
      (s) => (s.status, s.storeOverview?.store.id ?? s.session?.user.storeId),
    ),
  );
  ref.watch(featureFlagsProvider.select((f) => f.aiAssistantEnabled));

  return AiAssistantController(
    orchestrator: ref.watch(agentOrchestratorProvider),
    speechEngine: ref.watch(speechInputEngineProvider),
    getLocaleCode: () => ref.read(authControllerProvider).localeCode,
    getFeatureFlags: () => ref.read(featureFlagsProvider),
  );
});
