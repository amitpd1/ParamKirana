import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'action_proposal_card.dart';
import 'agent_assistant_controller.dart';
import 'agent_proposal_models.dart';
import 'runtime/agent_runtime_models.dart';
import 'runtime/ai_runtime_providers.dart';

/// Opens the on-device AI Assistant bottom sheet.
///
/// Strictly gated behind `ai_assistant_enabled` (defense in depth: refuses to
/// open if the feature flag is off).
Future<void> showAiAssistantSheet(
  BuildContext context,
  WidgetRef ref,
) async {
  if (!ref.read(featureFlagsProvider).aiAssistantEnabled) {
    return;
  }

  final scaffoldMessenger = ScaffoldMessenger.of(context);
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (sheetContext) => AiAssistantSheet(
      hostScaffoldMessenger: scaffoldMessenger,
    ),
  );
}

class AiAssistantSheet extends ConsumerStatefulWidget {
  const AiAssistantSheet({
    super.key,
    this.hostScaffoldMessenger,
  });

  final ScaffoldMessengerState? hostScaffoldMessenger;

  @override
  ConsumerState<AiAssistantSheet> createState() => _AiAssistantSheetState();
}

class _AiAssistantSheetState extends ConsumerState<AiAssistantSheet> {
  final TextEditingController _inputController = TextEditingController();
  AiAssistantController? _capturedController;

  @override
  void dispose() {
    unawaited(_capturedController?.stopVoiceListening() ?? Future<void>.value());
    _inputController.dispose();
    super.dispose();
  }

  Future<void> _submitText([String? override]) async {
    final text = (override ?? _inputController.text).trim();
    if (text.isEmpty) return;
    if (override != null) {
      _inputController.text = override;
    }
    await ref
        .read(aiAssistantControllerProvider.notifier)
        .submitUtterance(text);
  }

  Future<void> _handleConfirm() async {
    final l10n = AppLocalizations.of(context)!;
    final messenger =
        widget.hostScaffoldMessenger ?? ScaffoldMessenger.of(context);
    final controller = ref.read(aiAssistantControllerProvider.notifier);
    final outcome = await controller.confirmActiveProposal();
    if (!mounted || outcome == null || !outcome.isSuccess) return;

    _inputController.clear();
    final undoDraft = outcome.undoMutation;
    final savedTitle = outcome.displayTitle.trim().isNotEmpty
        ? outcome.displayTitle
        : l10n.aiProposalShopFallback;

    // Close the modal sheet first so the host Scaffold's 10-second Undo
    // SnackBar is immediately visible and tappable by the owner.
    if (Navigator.of(context).canPop()) {
      Navigator.of(context).pop();
    }

    if (!messenger.mounted) return;
    messenger.hideCurrentSnackBar();
    final snackBarController = messenger.showSnackBar(
      SnackBar(
        behavior: SnackBarBehavior.floating,
        duration: const Duration(seconds: 10),
        content: Text(l10n.aiActionSavedToast(savedTitle)),
        action: undoDraft == null
            ? null
            : SnackBarAction(
                label: l10n.aiUndoButton,
                onPressed: () {
                  unawaited(
                    _executeUndoToast(
                      controller: controller,
                      undoDraft: undoDraft,
                      messenger: messenger,
                      l10n: l10n,
                      title: savedTitle,
                    ),
                  );
                },
              ),
      ),
    );
    if (undoDraft != null) {
      unawaited(
        snackBarController.closed.then((_) {
          controller.clearPendingUndoIfMatches(undoDraft);
        }),
      );
    }
  }

  static Future<void> _executeUndoToast({
    required AiAssistantController controller,
    required InverseMutationDraft undoDraft,
    required ScaffoldMessengerState messenger,
    required AppLocalizations l10n,
    required String title,
  }) async {
    final undoOutcome = await controller.executeUndoDraft(undoDraft);
    if (!messenger.mounted) return;

    if (undoOutcome != null && undoOutcome.isSuccess) {
      messenger
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(
            behavior: SnackBarBehavior.floating,
            duration: const Duration(seconds: 4),
            content: Text(l10n.aiActionUndoneToast(title)),
          ),
        );
      return;
    }

    final errorMessage = undoOutcome?.errorCode == 'UNDO_EXPIRED'
        ? l10n.aiErrorUndoExpired
        : l10n.aiErrorUndoFailed;
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(
        SnackBar(
          behavior: SnackBarBehavior.floating,
          duration: const Duration(seconds: 5),
          content: Text(errorMessage),
        ),
      );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final flags = ref.watch(featureFlagsProvider);
    _capturedController = ref.read(aiAssistantControllerProvider.notifier);

    if (!flags.aiAssistantEnabled) {
      return Padding(
        padding: const EdgeInsets.all(20),
        child: Text(l10n.aiErrorFeatureDisabled),
      );
    }

    final state = ref.watch(aiAssistantControllerProvider);
    final capabilityAsync = ref.watch(deviceCapabilityProfileProvider);
    final tier =
        capabilityAsync.valueOrNull?.tier ?? AiDeviceTier.tier0RuleOnly;

    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final maxHeight = MediaQuery.sizeOf(context).height * 0.88;

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: maxHeight),
      child: Padding(
        key: const Key('ai_assistant_sheet'),
        padding: EdgeInsets.fromLTRB(16, 4, 16, 16 + bottomInset),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // Header + on-device tier chip
              Row(
                children: [
                  const Icon(Icons.auto_awesome, color: Color(0xFF0F766E)),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      l10n.aiAssistantTitle,
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  Chip(
                    label: Text(
                      _tierLabel(l10n, tier),
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    visualDensity: VisualDensity.compact,
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                l10n.aiAssistantPrivacyNotice,
                style: TextStyle(
                  fontSize: 13,
                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                ),
              ),
              const SizedBox(height: 14),

              // Command input row (text + offline mic + send)
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      key: const Key('ai_assistant_input'),
                      controller: _inputController,
                      textInputAction: TextInputAction.send,
                      enabled: !state.isProcessing && !state.isExecuting,
                      onSubmitted: (_) => unawaited(_submitText()),
                      decoration: InputDecoration(
                        hintText: l10n.aiInputHint,
                        border: const OutlineInputBorder(),
                        contentPadding: const EdgeInsets.symmetric(
                          horizontal: 14,
                          vertical: 14,
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  IconButton.filledTonal(
                    key: const Key('ai_assistant_mic_button'),
                    tooltip: state.isListening
                        ? l10n.aiMicStopTooltip
                        : l10n.aiMicStartTooltip,
                    style: IconButton.styleFrom(
                      minimumSize: const Size(52, 52),
                      backgroundColor: state.isListening
                          ? const Color(0xFFFEE2E2)
                          : null,
                      foregroundColor: state.isListening
                          ? const Color(0xFFB91C1C)
                          : const Color(0xFF0F766E),
                    ),
                    onPressed: state.isProcessing || state.isExecuting
                        ? null
                        : () => unawaited(
                              ref
                                  .read(aiAssistantControllerProvider.notifier)
                                  .toggleVoiceListening(),
                            ),
                    icon: Icon(state.isListening ? Icons.stop : Icons.mic),
                  ),
                  const SizedBox(width: 6),
                  IconButton.filled(
                    key: const Key('ai_assistant_send_button'),
                    tooltip: l10n.aiSendTooltip,
                    style: IconButton.styleFrom(
                      minimumSize: const Size(52, 52),
                      backgroundColor: const Color(0xFF0F766E),
                      foregroundColor: Colors.white,
                    ),
                    onPressed: state.isProcessing || state.isExecuting
                        ? null
                        : () => unawaited(_submitText()),
                    icon: const Icon(Icons.send),
                  ),
                ],
              ),

              if (state.isListening) ...[
                const SizedBox(height: 8),
                Row(
                  children: [
                    const SizedBox(
                      width: 14,
                      height: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        state.liveTranscript.isNotEmpty
                            ? state.liveTranscript
                            : l10n.aiListeningStatus,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF0F766E),
                        ),
                      ),
                    ),
                  ],
                ),
              ],

              if (state.errorCode != null) ...[
                const SizedBox(height: 12),
                _ErrorBanner(
                  message: _localizedErrorMessage(l10n, state.errorCode!),
                ),
              ],

              const SizedBox(height: 14),

              // Dynamic outcome body
              if (state.isProcessing)
                const Padding(
                  padding: EdgeInsets.symmetric(vertical: 20),
                  child: Center(child: CircularProgressIndicator()),
                )
              else if (state.lastOutcome != null)
                _buildOutcomeWidget(context, l10n, state)
              else
                _ExampleCommandsList(
                  onSelectExample: (example) => unawaited(_submitText(example)),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildOutcomeWidget(
    BuildContext context,
    AppLocalizations l10n,
    AiAssistantState state,
  ) {
    final outcome = state.lastOutcome!;
    switch (outcome) {
      case AgentFeatureDisabledOutcome():
        return _ErrorBanner(message: l10n.aiErrorFeatureDisabled);

      case AgentProposalOutcome(:final draft):
        return ActionProposalCard(
          draft: draft,
          highRiskAcknowledged: state.highRiskAcknowledged,
          isExecuting: state.isExecuting,
          onHighRiskChanged: (checked) => ref
              .read(aiAssistantControllerProvider.notifier)
              .setHighRiskAcknowledged(checked),
          onConfirm: () => unawaited(_handleConfirm()),
          onCancel: () {
            ref.read(aiAssistantControllerProvider.notifier).cancelProposal();
          },
        );

      case AgentBlockedOutcome():
        return Card(
          key: const Key('ai_blocked_card'),
          margin: EdgeInsets.zero,
          color: const Color(0xFFFEE2E2),
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(
                  Icons.gpp_bad_outlined,
                  color: Color(0xFFB91C1C),
                  size: 26,
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.aiBlockedTitle,
                        style: const TextStyle(
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                          color: Color(0xFF991B1B),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        l10n.aiBlockedBody,
                        style: const TextStyle(
                          fontSize: 14,
                          color: Color(0xFF7F1D1D),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );

      case AgentUnrecognizedOutcome(:final reasonCode):
        return _ErrorBanner(
          message: _localizedErrorMessage(l10n, reasonCode),
        );

      case AgentReadAnswerOutcome():
        return _ReadAnswerCard(outcome: outcome);
    }
  }

  String _tierLabel(AppLocalizations l10n, AiDeviceTier tier) {
    switch (tier) {
      case AiDeviceTier.tier0RuleOnly:
        return l10n.aiTierBadgeRuleOnly;
      case AiDeviceTier.tier1Slm1b:
        return l10n.aiTierBadgeSlm1b;
      case AiDeviceTier.tier2Slm3b:
        return l10n.aiTierBadgeSlm3b;
    }
  }

  String _localizedErrorMessage(AppLocalizations l10n, String code) {
    switch (code) {
      case 'FEATURE_DISABLED':
        return l10n.aiErrorFeatureDisabled;
      case 'NO_PRODUCT_MATCH':
        return l10n.aiErrorNoProductMatch;
      case 'AMBIGUOUS_PRODUCT_MATCH':
        return l10n.aiErrorAmbiguousMatch;
      case 'INVALID_PRICE':
        return l10n.aiErrorInvalidPrice;
      case 'UNSUPPORTED_RELATIVE_DELTA':
        return l10n.aiErrorRelativeDelta;
      case 'BLAST_RADIUS_EXCEEDED':
        return l10n.aiErrorBlastRadius;
      case 'SPEECH_UNAVAILABLE':
        return l10n.aiErrorSpeechUnavailable;
      case 'RATE_LIMITED':
        return l10n.aiErrorRateLimited;
      case 'PRICE_EXCEEDS_MRP':
        return l10n.aiErrorPriceExceedsMrp;
      case 'HIGH_RISK_CONFIRMATION_REQUIRED':
        return l10n.aiErrorHighRiskRequired;
      case 'RESTRICTED_ITEM_BLOCKED':
        return l10n.aiErrorRestrictedItem;
      case 'NOT_A_LOOSE_ITEM':
        return l10n.aiErrorNotLooseItem;
      case 'READ_QUERY_FAILED':
        return l10n.aiErrorReadQueryFailed;
      case 'NETWORK_ERROR':
        return l10n.aiErrorNetwork;
      case 'AGENT_ACTION_ID_REUSED':
        return l10n.aiErrorActionReused;
      case 'OWNER_ROLE_REQUIRED':
      case 'STORE_ACCESS_DENIED':
        return l10n.aiErrorOwnerRequired;
      case 'INVALID_ARGS':
        return l10n.aiErrorInvalidArgs;
      case 'UNDO_EXPIRED':
        return l10n.aiErrorUndoExpired;
      case 'UNRECOGNIZED_INTENT':
      case 'EMPTY_UTTERANCE':
        return l10n.aiErrorUnrecognized;
      default:
        return l10n.genericErrorTryAgain;
    }
  }
}

class _ExampleCommandsList extends StatelessWidget {
  const _ExampleCommandsList({required this.onSelectExample});

  final ValueChanged<String> onSelectExample;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final examples = [
      l10n.aiExamplePrice,
      l10n.aiExampleStock,
      l10n.aiExampleOutOfStockList,
      l10n.aiExampleDailySummary,
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          l10n.aiExamplesHeading,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [
            for (final example in examples)
              ActionChip(
                label: Text(example),
                onPressed: () => onSelectExample(example),
              ),
          ],
        ),
      ],
    );
  }
}

class _ReadAnswerCard extends StatelessWidget {
  const _ReadAnswerCard({required this.outcome});

  final AgentReadAnswerOutcome outcome;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Card(
      key: const Key('ai_read_answer_card'),
      margin: EdgeInsets.zero,
      color: const Color(0xFFF0FDFA),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: _buildBody(l10n),
      ),
    );
  }

  Widget _buildBody(AppLocalizations l10n) {
    switch (outcome.kind) {
      case AgentReadAnswerKind.outOfStockItems:
        if (outcome.products.isEmpty) {
          return Text(
            l10n.aiReadOutOfStockEmpty,
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.aiReadOutOfStockTitle(outcome.products.length),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            for (final item in outcome.products.take(8))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        item.packSizeLabel != null
                            ? '${item.name} (${item.packSizeLabel})'
                            : item.name,
                        style: const TextStyle(fontSize: 15),
                      ),
                    ),
                    Text(
                      formatInrFromPaise(item.pricePaise),
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        );

      case AgentReadAnswerKind.storeItemMatches:
      case AgentReadAnswerKind.masterCatalogMatches:
        if (outcome.products.isEmpty) {
          return Text(
            l10n.aiReadMatchesEmpty,
            style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
          );
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.aiReadMatchesTitle(outcome.products.length),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 8),
            for (final item in outcome.products.take(10))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        item.packSizeLabel != null
                            ? '${item.name} (${item.packSizeLabel})'
                            : item.name,
                        style: const TextStyle(fontSize: 15),
                      ),
                    ),
                    Text(
                      formatInrFromPaise(item.pricePaise),
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
          ],
        );

      case AgentReadAnswerKind.storeHours:
        final hours = outcome.storeHours ?? StoreHours.defaultHours;
        final isOpenNow = outcome.storeIsOpenNow ?? true;
        final orderedDays = <(String, StoreDayHours)>[
          (l10n.aiProposalDayMon, hours.mon),
          (l10n.aiProposalDayTue, hours.tue),
          (l10n.aiProposalDayWed, hours.wed),
          (l10n.aiProposalDayThu, hours.thu),
          (l10n.aiProposalDayFri, hours.fri),
          (l10n.aiProposalDaySat, hours.sat),
          (l10n.aiProposalDaySun, hours.sun),
        ];
        final first = hours.mon;
        final allSame = orderedDays.every(
          (entry) =>
              entry.$2.open == first.open &&
              entry.$2.openTime == first.openTime &&
              entry.$2.closeTime == first.closeTime,
        );

        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.aiReadStoreHoursTitle,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                Text(
                  isOpenNow ? l10n.shopStatusOnline : l10n.shopStatusClosed,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w700,
                    color: isOpenNow
                        ? const Color(0xFF15803D)
                        : const Color(0xFFB91C1C),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 6),
            if (allSame && first.open)
              Text(
                l10n.onboardingDailyHoursSummary(
                  first.openTime,
                  first.closeTime,
                ),
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                ),
              )
            else
              for (final entry in orderedDays)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 2),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          entry.$1,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                      Text(
                        entry.$2.open
                            ? '${entry.$2.openTime} – ${entry.$2.closeTime}'
                            : l10n.aiProposalHoursClosed,
                        style: const TextStyle(fontSize: 14),
                      ),
                    ],
                  ),
                ),
          ],
        );

      case AgentReadAnswerKind.dailySummary:
        final summary = outcome.dailySummary;
        if (summary == null) {
          return Text(l10n.genericErrorTryAgain);
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.aiReadDailySummaryTitle(summary.dateIst),
              style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 6),
            Text(
              l10n.aiReadDailySummaryBody(
                summary.totalOrders,
                summary.deliveredOrders,
                formatInrFromPaise(summary.grossSalesPaise),
              ),
              style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
            ),
          ],
        );
    }
  }
}

class _ErrorBanner extends StatelessWidget {
  const _ErrorBanner({required this.message});

  final String message;

  @override
  Widget build(BuildContext context) {
    return Container(
      key: const Key('ai_error_banner'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF3C7),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFF59E0B)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Icon(Icons.info_outline, color: Color(0xFF92400E), size: 20),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w600,
                color: Color(0xFF78350F),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
