import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';

/// Plain-English reject reason picker dialog used by both the incoming alert
/// overlay and the Order Detail screen.
Future<String?> showRejectOrderReasonDialog(BuildContext context) async {
  return showDialog<String>(
    context: context,
    builder: (_) => const _RejectOrderReasonDialog(),
  );
}

class _RejectOrderReasonDialog extends StatefulWidget {
  const _RejectOrderReasonDialog();

  @override
  State<_RejectOrderReasonDialog> createState() =>
      _RejectOrderReasonDialogState();
}

class _RejectOrderReasonDialogState extends State<_RejectOrderReasonDialog> {
  String? _selectedKey;
  final TextEditingController _otherController = TextEditingController();

  @override
  void dispose() {
    _otherController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final presets = <({String key, String label})>[
      (key: 'out_of_stock', label: l10n.orderRejectReasonOutOfStock),
      (key: 'closing_soon', label: l10n.orderRejectReasonClosingSoon),
      (key: 'outside_area', label: l10n.orderRejectReasonOutsideArea),
      (key: 'other', label: l10n.orderRejectReasonOther),
    ];

    final isOther = _selectedKey == 'other';
    final chosenReason = isOther
        ? _otherController.text.trim()
        : presets
            .where((p) => p.key == _selectedKey)
            .map((p) => p.label)
            .firstOrNull;
    final canSubmit = chosenReason != null && chosenReason.length >= 2;

    return AlertDialog(
      title: Text(l10n.orderRejectDialogTitle),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final preset in presets)
              RadioListTile<String>(
                key: Key('reject_reason_${preset.key}'),
                value: preset.key,
                groupValue: _selectedKey,
                contentPadding: EdgeInsets.zero,
                title: Text(
                  preset.label,
                  style: const TextStyle(fontSize: 16),
                ),
                onChanged: (val) => setState(() => _selectedKey = val),
              ),
            if (isOther) ...[
              const SizedBox(height: 8),
              TextField(
                key: const Key('reject_reason_other_input'),
                controller: _otherController,
                maxLength: 160,
                decoration: InputDecoration(
                  labelText: l10n.orderRejectOtherHint,
                  border: const OutlineInputBorder(),
                ),
                onChanged: (_) => setState(() {}),
              ),
            ],
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.orderActionCancel),
        ),
        FilledButton(
          key: const Key('reject_reason_confirm_button'),
          style: FilledButton.styleFrom(
            backgroundColor: Colors.red.shade700,
            foregroundColor: Colors.white,
            minimumSize: const Size(120, 48),
          ),
          onPressed: canSubmit
              ? () => Navigator.of(context).pop(chosenReason)
              : null,
          child: Text(l10n.orderRejectConfirmButton),
        ),
      ],
    );
  }
}
