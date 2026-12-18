import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';

import '../../core/formatters/indian_formatters.dart';
import 'agent_proposal_models.dart';

/// Two-Phase Commit preview card (Spec 04 Section 5 & B-11).
///
/// Always displays a clear Before -> After diff, product photo (when available),
/// red MRP / high-risk warning banners, a big green **Confirm & Save** button,
/// and a **Cancel** button.
class ActionProposalCard extends StatelessWidget {
  const ActionProposalCard({
    super.key,
    required this.draft,
    required this.highRiskAcknowledged,
    required this.isExecuting,
    required this.onHighRiskChanged,
    required this.onConfirm,
    required this.onCancel,
  });

  final ProposedActionDraft draft;
  final bool highRiskAcknowledged;
  final bool isExecuting;
  final ValueChanged<bool> onHighRiskChanged;
  final VoidCallback onConfirm;
  final VoidCallback onCancel;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final isBlockedMrp = draft.riskLevel == AgentActionRiskLevel.blockedAboveMrp;
    final isHighRisk = draft.riskLevel == AgentActionRiskLevel.highRiskWarning;
    final canTapConfirm = !isExecuting &&
        draft.canConfirm &&
        (!draft.requiresHighRiskAck || highRiskAcknowledged);

    final diffPair = _buildBeforeAfterStrings(l10n);
    final resolvedTitle = _resolvedTitle(l10n);

    return Card(
      key: const Key('ai_action_proposal_card'),
      margin: EdgeInsets.zero,
      elevation: 2,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(
          color: isBlockedMrp || isHighRisk
              ? const Color(0xFFDC2626)
              : const Color(0xFF0F766E),
          width: 1.5,
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Icon(
                  isBlockedMrp || isHighRisk
                      ? Icons.warning_amber_rounded
                      : Icons.fact_check_outlined,
                  color: isBlockedMrp || isHighRisk
                      ? const Color(0xFFB91C1C)
                      : const Color(0xFF0F766E),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.aiProposalHeading,
                    style: const TextStyle(
                      fontSize: 16,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),

            // Product photo + title + action label
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _ProductThumbnail(imageUrl: draft.imageUrl),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _actionLabel(l10n),
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF0F766E),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        draft.packSizeLabel != null &&
                                draft.packSizeLabel!.isNotEmpty
                            ? '$resolvedTitle ${draft.packSizeLabel}'
                            : resolvedTitle,
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      if (draft.hoursDayKey != null) ...[
                        const SizedBox(height: 2),
                        Text(
                          _localizedDayLabel(l10n, draft.hoursDayKey!),
                          key: const Key('ai_proposal_hours_day_label'),
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF115E59),
                          ),
                        ),
                      ],
                      if (draft.mrpPaise != null && draft.mrpPaise! > 0) ...[
                        const SizedBox(height: 2),
                        Text(
                          l10n.aiProposalMrpNote(
                            formatInrFromPaise(draft.mrpPaise!),
                          ),
                          style: TextStyle(
                            fontSize: 13,
                            color: Theme.of(context)
                                .colorScheme
                                .onSurfaceVariant,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),

            // Before -> After diff container
            Container(
              key: const Key('ai_proposal_diff_box'),
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
              decoration: BoxDecoration(
                color: const Color(0xFFF0FDFA),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0xFF99F6E4)),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              l10n.aiProposalBeforeLabel,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF475569),
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              diffPair.before,
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF334155),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Icon(
                          Icons.arrow_forward,
                          color: Color(0xFF0F766E),
                        ),
                      ),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              l10n.aiProposalAfterLabel,
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF475569),
                              ),
                            ),
                            const SizedBox(height: 2),
                            Text(
                              diffPair.after,
                              textAlign: TextAlign.end,
                              style: TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w800,
                                color: isBlockedMrp
                                    ? const Color(0xFFB91C1C)
                                    : const Color(0xFF15803D),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${diffPair.before} → ${diffPair.after}',
                    key: const Key('ai_proposal_diff_line'),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF115E59),
                    ),
                  ),
                  if (draft.hasWeightStepsChange) ...[
                    const SizedBox(height: 6),
                    Text(
                      '${l10n.aiProposalWeightsLabel}: '
                      '${_formatWeightSteps(draft.beforeWeightStepsGrams!)} → '
                      '${_formatWeightSteps(draft.afterWeightStepsGrams!)}',
                      key: const Key('ai_proposal_weights_diff_line'),
                      style: const TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF334155),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            // Red MRP ceiling block banner (both single-item and bulk category)
            if (isBlockedMrp) ...[
              const SizedBox(height: 12),
              Container(
                key: const Key('ai_proposal_mrp_blocked_banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEE2E2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFEF4444)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.block, color: Color(0xFFB91C1C), size: 20),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        draft.mrpPaise != null
                            ? l10n.aiProposalAboveMrpError(
                                formatInrFromPaise(draft.mrpPaise!),
                              )
                            : l10n.aiProposalBulkAboveMrpError,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF991B1B),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            // Red/amber high-risk >50% / >30% delta warning + explicit checkbox
            if (isHighRisk) ...[
              const SizedBox(height: 12),
              Container(
                key: const Key('ai_proposal_high_risk_banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEE2E2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFDC2626)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Icon(
                          Icons.warning_amber_rounded,
                          color: Color(0xFFB91C1C),
                          size: 20,
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            l10n.aiProposalHighRiskWarning(
                              (draft.priceDeltaPercent ?? 0).toStringAsFixed(0),
                            ),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: Color(0xFF991B1B),
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    CheckboxListTile(
                      key: const Key('ai_proposal_high_risk_checkbox'),
                      value: highRiskAcknowledged,
                      onChanged: isExecuting
                          ? null
                          : (checked) => onHighRiskChanged(checked == true),
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      dense: true,
                      title: Text(
                        l10n.aiProposalHighRiskCheckbox,
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF7F1D1D),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],

            const SizedBox(height: 16),

            // Big green Confirm & Save + Cancel buttons
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    key: const Key('ai_proposal_cancel_button'),
                    style: OutlinedButton.styleFrom(
                      minimumSize: const Size.fromHeight(52),
                    ),
                    onPressed: isExecuting ? null : onCancel,
                    child: Text(l10n.aiProposalCancelButton),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  flex: 2,
                  child: FilledButton.icon(
                    key: const Key('ai_proposal_confirm_button'),
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF15803D),
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(52),
                    ),
                    onPressed: canTapConfirm ? onConfirm : null,
                    icon: isExecuting
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2,
                              color: Colors.white,
                            ),
                          )
                        : const Icon(Icons.check_circle_outline),
                    label: Text(
                      isExecuting
                          ? l10n.aiProposalSavingButton
                          : l10n.aiProposalConfirmButton,
                      style: const TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  String _resolvedTitle(AppLocalizations l10n) {
    if (draft.displayTitle.trim().isNotEmpty) {
      return draft.displayTitle;
    }
    if (draft.toolName == 'bulk_adjust_category_price') {
      return l10n.aiProposalCategoryFallback;
    }
    return l10n.aiProposalShopFallback;
  }

  String _actionLabel(AppLocalizations l10n) {
    switch (draft.toolName) {
      case 'update_item_price':
        return l10n.aiProposalActionPrice;
      case 'toggle_item_stock':
        return l10n.aiProposalActionStock;
      case 'update_loose_item_price':
        return l10n.aiProposalActionLoosePrice;
      case 'bulk_adjust_category_price':
        return l10n.aiProposalActionBulkPrice(draft.affectedItemCount);
      case 'add_item_from_master':
        return l10n.aiProposalActionAddMaster;
      case 'toggle_store_open_status':
        return l10n.aiProposalActionStoreOpen;
      case 'update_store_hours':
        return l10n.aiProposalActionStoreHours;
      default:
        return l10n.aiProposalHeading;
    }
  }

  ({String before, String after}) _buildBeforeAfterStrings(
    AppLocalizations l10n,
  ) {
    if (draft.beforePricePaise != null && draft.afterPricePaise != null) {
      return (
        before: formatInrFromPaise(draft.beforePricePaise!),
        after: formatInrFromPaise(draft.afterPricePaise!),
      );
    }
    if (draft.afterInStock != null && draft.toolName == 'toggle_item_stock') {
      final beforeText = draft.beforeInStock == null
          ? '—'
          : (draft.beforeInStock! ? l10n.stockOn : l10n.stockOff);
      final afterText = draft.afterInStock! ? l10n.stockOn : l10n.stockOff;
      return (before: beforeText, after: afterText);
    }
    if (draft.beforeStoreOpen != null && draft.afterStoreOpen != null) {
      return (
        before: draft.beforeStoreOpen!
            ? l10n.shopStatusOnline
            : l10n.shopStatusClosed,
        after: draft.afterStoreOpen!
            ? l10n.shopStatusOnline
            : l10n.shopStatusClosed,
      );
    }
    if (draft.toolName == 'update_store_hours') {
      final beforeText = draft.beforeHoursVaries
          ? l10n.aiProposalHoursVaries
          : (draft.beforeHoursClosed
              ? l10n.aiProposalHoursClosed
              : (draft.beforeHoursRange ?? '—'));
      final afterText = draft.afterHoursClosed
          ? l10n.aiProposalHoursClosed
          : (draft.afterHoursRange ?? '—');
      return (before: beforeText, after: afterText);
    }
    if (draft.bulkAdjustmentType != null && draft.bulkDelta != null) {
      final delta = draft.bulkDelta!;
      final sign = delta > 0 ? '+' : '';
      final afterText = draft.bulkAdjustmentType == 'PERCENT'
          ? '$sign${delta.toStringAsFixed(delta % 1 == 0 ? 0 : 1)}%'
          : '${delta > 0 ? '+' : ''}${formatInrFromPaise(delta.round())}';
      return (
        before: l10n.aiProposalItemsCount(draft.affectedItemCount),
        after: afterText,
      );
    }
    if (draft.afterPricePaise != null) {
      return (
        before: '—',
        after: formatInrFromPaise(draft.afterPricePaise!),
      );
    }
    return (before: '—', after: '—');
  }

  String _localizedDayLabel(AppLocalizations l10n, String dayKey) {
    switch (dayKey) {
      case 'ALL':
        return l10n.aiProposalDayAll;
      case 'sun':
        return l10n.aiProposalDaySun;
      case 'mon':
        return l10n.aiProposalDayMon;
      case 'tue':
        return l10n.aiProposalDayTue;
      case 'wed':
        return l10n.aiProposalDayWed;
      case 'thu':
        return l10n.aiProposalDayThu;
      case 'fri':
        return l10n.aiProposalDayFri;
      case 'sat':
        return l10n.aiProposalDaySat;
      default:
        return l10n.aiProposalDayAll;
    }
  }

  String _formatWeightSteps(List<int> grams) {
    if (grams.isEmpty) return '—';
    return grams.map((g) {
      if (g >= 1000 && g % 1000 == 0) {
        return '${g ~/ 1000} kg';
      }
      return '$g g';
    }).join(', ');
  }
}

class _ProductThumbnail extends StatelessWidget {
  const _ProductThumbnail({this.imageUrl});

  final String? imageUrl;

  bool get _hasNetworkUrl {
    final url = imageUrl?.trim();
    if (url == null || url.isEmpty) return false;
    return url.startsWith('https://') || url.startsWith('http://');
  }

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(10),
      child: Container(
        width: 56,
        height: 56,
        color: const Color(0xFFE2E8F0),
        child: _hasNetworkUrl
            ? Image.network(
                imageUrl!.trim(),
                width: 56,
                height: 56,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => const Icon(
                  Icons.inventory_2_outlined,
                  color: Color(0xFF475569),
                  size: 28,
                ),
              )
            : const Icon(
                Icons.inventory_2_outlined,
                color: Color(0xFF475569),
                size: 28,
              ),
      ),
    );
  }
}
