import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';

import '../../core/models/owner_models.dart';

const List<int> kStandardWeightStepsGrams = [100, 250, 500, 1000, 2000, 5000];

String formatWeightStepLabel(int grams) {
  if (grams >= 1000) {
    final kg = grams / 1000;
    return grams % 1000 == 0 ? '${kg.toInt()} kg' : '${kg.toStringAsFixed(1)} kg';
  }
  return '$grams g';
}

Future<List<int>?> showWeightStepsSheet(
  BuildContext context, {
  required StoreProductDto item,
}) {
  return showModalBottomSheet<List<int>>(
    context: context,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => _WeightStepsSheet(item: item),
  );
}

class _WeightStepsSheet extends StatefulWidget {
  const _WeightStepsSheet({required this.item});

  final StoreProductDto item;

  @override
  State<_WeightStepsSheet> createState() => _WeightStepsSheetState();
}

class _WeightStepsSheetState extends State<_WeightStepsSheet> {
  late Set<int> _selected;
  bool _showError = false;

  @override
  void initState() {
    super.initState();
    _selected = widget.item.weightStepsGrams.isNotEmpty
        ? widget.item.weightStepsGrams.toSet()
        : {250, 500, 1000};
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 24),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            l10n.itemsWeightsDialogTitle,
            style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
          ),
          const SizedBox(height: 4),
          Text(
            widget.item.nameEn,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
          ),
          const SizedBox(height: 6),
          Text(
            l10n.itemsWeightsDialogSubtitle,
            style: TextStyle(
              fontSize: 15,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 14),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: kStandardWeightStepsGrams.map((grams) {
              final selected = _selected.contains(grams);
              return FilterChip(
                key: Key('weight_step_chip_$grams'),
                label: Text(
                  formatWeightStepLabel(grams),
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                selected: selected,
                onSelected: (value) {
                  setState(() {
                    _showError = false;
                    if (value) {
                      _selected.add(grams);
                    } else {
                      _selected.remove(grams);
                    }
                  });
                },
              );
            }).toList(),
          ),
          if (_showError) ...[
            const SizedBox(height: 10),
            Text(
              l10n.itemsWeightsAtLeastOneError,
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: Colors.red.shade700,
              ),
            ),
          ],
          const SizedBox(height: 18),
          FilledButton(
            key: const Key('weight_steps_save_button'),
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
            onPressed: () {
              if (_selected.isEmpty) {
                setState(() => _showError = true);
                return;
              }
              final sorted = _selected.toList()..sort();
              Navigator.of(context).pop(sorted);
            },
            child: Text(l10n.itemsWeightsSaveButton),
          ),
        ],
      ),
    );
  }
}
