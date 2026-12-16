import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';

/// Opens the large custom number keypad bottom sheet for quick one-hand price edits.
/// Returns the chosen price in paise, or `null` if cancelled.
Future<int?> showPriceKeypadSheet(
  BuildContext context, {
  required StoreProductDto item,
}) {
  return showModalBottomSheet<int>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => PriceKeypadSheet(item: item),
  );
}

class PriceKeypadSheet extends StatefulWidget {
  const PriceKeypadSheet({super.key, required this.item});

  final StoreProductDto item;

  @override
  State<PriceKeypadSheet> createState() => _PriceKeypadSheetState();
}

class _PriceKeypadSheetState extends State<PriceKeypadSheet> {
  late String _rawRupees;
  String? _validationError;

  @override
  void initState() {
    super.initState();
    final paise = widget.item.pricePaise;
    if (paise % 100 == 0) {
      _rawRupees = (paise ~/ 100).toString();
    } else {
      _rawRupees = (paise / 100).toStringAsFixed(2);
    }
  }

  int get _parsedPaise {
    final parsed = double.tryParse(_rawRupees);
    if (parsed == null || parsed.isNaN || parsed.isInfinite || parsed <= 0) {
      return 0;
    }
    return (parsed * 100).round();
  }

  bool get _exceedsMrp =>
      widget.item.mrpPaise > 0 && _parsedPaise > widget.item.mrpPaise;

  void _onKeyTap(String key) {
    setState(() {
      _validationError = null;
      if (key == 'CLEAR') {
        _rawRupees = '';
        return;
      }
      if (key == 'BACK') {
        if (_rawRupees.isNotEmpty) {
          _rawRupees = _rawRupees.substring(0, _rawRupees.length - 1);
        }
        return;
      }
      if (key == '.') {
        if (_rawRupees.contains('.')) return;
        _rawRupees = _rawRupees.isEmpty ? '0.' : '$_rawRupees.';
        return;
      }
      // Limit to 2 decimal places and max 6 integer digits (₹9,99,999.99)
      if (_rawRupees.contains('.')) {
        final decimals = _rawRupees.split('.').last;
        if (decimals.length >= 2) return;
      } else if (_rawRupees.length >= 6) {
        return;
      }
      if (_rawRupees == '0') {
        _rawRupees = key;
      } else {
        _rawRupees = '$_rawRupees$key';
      }
    });
  }

  void _submit(AppLocalizations l10n) {
    final paise = _parsedPaise;
    if (paise <= 0) {
      setState(() => _validationError = l10n.itemsPriceMustBePositive);
      return;
    }
    Navigator.of(context).pop(paise);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final displayText = _rawRupees.isEmpty ? '0' : _rawRupees;

    return SingleChildScrollView(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        l10n.itemsPriceKeypadTitle,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: Color(0xFF4B5563),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        widget.item.nameEn,
                        style: const TextStyle(
                          fontSize: 19,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              decoration: BoxDecoration(
                color: const Color(0xFFF3F4F6),
                borderRadius: BorderRadius.circular(14),
                border: Border.all(
                  color: _exceedsMrp
                      ? const Color(0xFFD97706)
                      : const Color(0xFFD1D5DB),
                  width: _exceedsMrp ? 2 : 1,
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      '₹$displayText',
                      key: const Key('price_keypad_display'),
                      style: const TextStyle(
                        fontSize: 32,
                        fontWeight: FontWeight.w900,
                      ),
                    ),
                  ),
                  if (widget.item.mrpPaise > 0)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 10,
                        vertical: 6,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFD1D5DB)),
                      ),
                      child: Text(
                        l10n.itemsMrpLabel(
                          formatInrFromPaise(widget.item.mrpPaise),
                        ),
                        key: const Key('price_keypad_mrp_badge'),
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF374151),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            if (_exceedsMrp) ...[
              const SizedBox(height: 10),
              Container(
                key: const Key('price_keypad_mrp_warning'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF3C7),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFD97706)),
                ),
                child: Row(
                  children: [
                    const Icon(
                      Icons.warning_amber_rounded,
                      color: Color(0xFF92400E),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        l10n.itemsPriceAboveMrpWarning(
                          formatInrFromPaise(widget.item.mrpPaise),
                        ),
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF78350F),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            if (_validationError != null) ...[
              const SizedBox(height: 8),
              Text(
                _validationError!,
                key: const Key('price_keypad_error'),
                style: TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w700,
                  color: Colors.red.shade700,
                ),
              ),
            ],
            const SizedBox(height: 14),
            _buildKeypadGrid(),
            const SizedBox(height: 14),
            Row(
              children: [
                OutlinedButton(
                  key: const Key('price_keypad_clear'),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(84, 54),
                  ),
                  onPressed: () => _onKeyTap('CLEAR'),
                  child: const Text('C', style: TextStyle(fontSize: 18)),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: FilledButton.icon(
                    key: const Key('price_keypad_save'),
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF15803D),
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(54),
                    ),
                    onPressed: () => _submit(l10n),
                    icon: const Icon(Icons.check),
                    label: Text(l10n.itemsPriceSaveButton),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildKeypadGrid() {
    const rows = [
      ['1', '2', '3'],
      ['4', '5', '6'],
      ['7', '8', '9'],
      ['.', '0', 'BACK'],
    ];

    return Column(
      children: [
        for (final row in rows) ...[
          Row(
            children: [
              for (var i = 0; i < row.length; i++) ...[
                Expanded(
                  child: _KeypadButton(
                    value: row[i],
                    onTap: () => _onKeyTap(row[i]),
                  ),
                ),
                if (i != row.length - 1) const SizedBox(width: 10),
              ],
            ],
          ),
          const SizedBox(height: 10),
        ],
      ],
    );
  }
}

class _KeypadButton extends StatelessWidget {
  const _KeypadButton({required this.value, required this.onTap});

  final String value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isBackspace = value == 'BACK';
    final keyName = isBackspace
        ? 'price_keypad_backspace'
        : (value == '.' ? 'price_keypad_dot' : 'price_keypad_key_$value');

    return SizedBox(
      height: 56,
      child: ElevatedButton(
        key: Key(keyName),
        style: ElevatedButton.styleFrom(
          elevation: 0,
          backgroundColor: const Color(0xFFF3F4F6),
          foregroundColor: const Color(0xFF111827),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(12),
            side: const BorderSide(color: Color(0xFFE5E7EB)),
          ),
        ),
        onPressed: onTap,
        child: isBackspace
            ? const Icon(Icons.backspace_outlined, size: 22)
            : Text(
                value,
                style: const TextStyle(
                  fontSize: 22,
                  fontWeight: FontWeight.w800,
                ),
              ),
      ),
    );
  }
}
