import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'weight_steps_sheet.dart';

Future<void> showAddFromMasterCatalogSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => const SizedBox(
      height: 540,
      child: _AddFromMasterCatalogSheet(),
    ),
  );
}

class _AddFromMasterCatalogSheet extends ConsumerStatefulWidget {
  const _AddFromMasterCatalogSheet();

  @override
  ConsumerState<_AddFromMasterCatalogSheet> createState() =>
      _AddFromMasterCatalogSheetState();
}

class _AddFromMasterCatalogSheetState
    extends ConsumerState<_AddFromMasterCatalogSheet> {
  final TextEditingController _queryController = TextEditingController();
  List<MasterCatalogItem> _results = const [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_search(''));
  }

  @override
  void dispose() {
    _queryController.dispose();
    super.dispose();
  }

  Future<void> _search(String q) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final items = await ref
          .read(itemsControllerProvider.notifier)
          .searchMasterCatalog(query: q);
      if (!mounted) return;
      setState(() {
        _results = items;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = AppLocalizations.of(context)!.genericErrorTryAgain;
      });
    }
  }

  Future<void> _add(MasterCatalogItem item) async {
    final l10n = AppLocalizations.of(context)!;
    final ok = await ref
        .read(itemsControllerProvider.notifier)
        .addMasterItem(item);
    if (!mounted) return;
    if (ok) {
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(
          SnackBar(content: Text(l10n.itemsCatalogAddedToast(item.nameEn))),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final existingMasterIds =
        ref.watch(itemsControllerProvider).existingMasterProductIds;

    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  l10n.itemsCatalogSheetTitle,
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              IconButton(
                onPressed: () => Navigator.of(context).pop(),
                icon: const Icon(Icons.close),
              ),
            ],
          ),
          const SizedBox(height: 8),
          TextField(
            key: const Key('master_catalog_search_input'),
            controller: _queryController,
            decoration: InputDecoration(
              hintText: l10n.itemsCatalogSearchHint,
              prefixIcon: const Icon(Icons.search),
              border: const OutlineInputBorder(),
            ),
            onChanged: (value) => unawaited(_search(value)),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? Center(child: Text(_error!))
                    : _results.isEmpty
                        ? Center(child: Text(l10n.itemsNoSearchMatches))
                        : ListView.separated(
                            itemCount: _results.length,
                            separatorBuilder: (_, __) =>
                                const Divider(height: 12),
                            itemBuilder: (context, index) {
                              final item = _results[index];
                              final alreadyAdded = item.alreadyAdded ||
                                  existingMasterIds.contains(item.id);
                              return ListTile(
                                contentPadding: EdgeInsets.zero,
                                title: Text(
                                  item.nameEn,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                                subtitle: Text(
                                  [
                                    if (item.packSizeLabel.isNotEmpty)
                                      item.packSizeLabel,
                                    l10n.itemsMrpLabel(
                                      formatInrFromPaise(item.mrpPaise),
                                    ),
                                  ].join(' · '),
                                  style: const TextStyle(fontSize: 14),
                                ),
                                trailing: alreadyAdded
                                    ? Chip(
                                        label: Text(
                                          l10n.itemsCatalogAlreadyAdded,
                                        ),
                                      )
                                    : FilledButton(
                                        key: Key(
                                          'master_catalog_add_${item.id}',
                                        ),
                                        style: FilledButton.styleFrom(
                                          minimumSize: const Size(80, 44),
                                        ),
                                        onPressed: () => _add(item),
                                        child: Text(l10n.itemsCatalogAddButton),
                                      ),
                              );
                            },
                          ),
          ),
        ],
      ),
    );
  }
}

Future<void> showAddCustomItemSheet(BuildContext context) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
    ),
    builder: (_) => const _AddCustomItemSheet(),
  );
}

class _AddCustomItemSheet extends ConsumerStatefulWidget {
  const _AddCustomItemSheet();

  @override
  ConsumerState<_AddCustomItemSheet> createState() =>
      _AddCustomItemSheetState();
}

class _AddCustomItemSheetState extends ConsumerState<_AddCustomItemSheet> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _priceController = TextEditingController();
  final TextEditingController _mrpController = TextEditingController();

  bool _isLoose = false;
  final Set<int> _selectedWeights = {250, 500, 1000};
  String? _selectedCategoryId;
  String? _uploadedImageUrl;
  bool _submitting = false;
  String? _errorMessage;

  @override
  void dispose() {
    _nameController.dispose();
    _priceController.dispose();
    _mrpController.dispose();
    super.dispose();
  }

  Future<void> _pickPhoto() async {
    final photo = await ref.read(shopPhotoPickerProvider).pickShopPhoto();
    if (photo == null || !mounted) return;
    setState(() => _submitting = true);
    try {
      final url = await ref.read(ownerApiProvider).uploadCatalogImage(
            bytes: photo.bytes,
            fileName: photo.fileName,
          );
      if (!mounted) return;
      setState(() {
        _uploadedImageUrl = url;
        _submitting = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() => _submitting = false);
    }
  }

  Future<void> _save(
    AppLocalizations l10n,
    List<({String id, String name})> categories,
  ) async {
    final name = _nameController.text.trim();
    final priceRupees = double.tryParse(_priceController.text.trim()) ?? 0;
    final mrpRupees = double.tryParse(_mrpController.text.trim());
    final categoryId = _selectedCategoryId ??
        (categories.isNotEmpty
            ? categories.first.id
            : '00000000-0000-4000-8000-000000000001');

    if (name.length < 2 || priceRupees <= 0) {
      setState(() => _errorMessage = l10n.itemsCustomValidationError);
      return;
    }

    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    final result = await ref
        .read(itemsControllerProvider.notifier)
        .createCustomItem(
          CreateCustomItemRequest(
            nameEn: name,
            categoryId: categoryId,
            pricePaise: (priceRupees * 100).round(),
            mrpPaise: mrpRupees != null && mrpRupees > 0
                ? (mrpRupees * 100).round()
                : null,
            unitType: _isLoose ? 'LOOSE_WEIGHT' : 'PACKED',
            weightStepsGrams: _isLoose
                ? (_selectedWeights.isEmpty
                    ? const [250, 500, 1000]
                    : (_selectedWeights.toList()..sort()))
                : null,
            imageUrl: _uploadedImageUrl,
          ),
        );

    if (!mounted) return;

    if (result.isSuccess) {
      Navigator.of(context).pop();
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.itemsCustomAddedToast)));
      return;
    }

    setState(() {
      _submitting = false;
      _errorMessage = result.errorMessage ?? l10n.genericErrorTryAgain;
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final categories = ref.watch(itemsControllerProvider).allCategories;
    final effectiveCategories = categories.isNotEmpty
        ? categories
        : const [
            (
              id: '00000000-0000-4000-8000-000000000001',
              name: 'Daily Essentials',
            ),
          ];
    final currentCategoryId =
        _selectedCategoryId ?? effectiveCategories.first.id;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        16,
        20,
        MediaQuery.of(context).viewInsets.bottom + 24,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    l10n.itemsCustomSheetTitle,
                    style: const TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            if (_errorMessage != null) ...[
              const SizedBox(height: 8),
              Container(
                key: const Key('custom_item_error_banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEE2E2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFDC2626)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.block, color: Color(0xFFB91C1C)),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        _errorMessage!,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF991B1B),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 12),
            TextField(
              key: const Key('custom_item_name_input'),
              controller: _nameController,
              decoration: InputDecoration(
                labelText: l10n.itemsCustomNameLabel,
                hintText: l10n.itemsCustomNameHint,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: const Key('custom_item_category_dropdown'),
              value: currentCategoryId,
              decoration: InputDecoration(
                labelText: l10n.itemsCustomCategoryLabel,
                border: const OutlineInputBorder(),
              ),
              items: effectiveCategories
                  .map(
                    (cat) => DropdownMenuItem<String>(
                      value: cat.id,
                      child: Text(cat.name),
                    ),
                  )
                  .toList(),
              onChanged: (value) => setState(() => _selectedCategoryId = value),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('custom_item_price_input'),
                    controller: _priceController,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: l10n.itemsCustomPriceLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: const Key('custom_item_mrp_input'),
                    controller: _mrpController,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: l10n.itemsCustomMrpLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            SwitchListTile(
              key: const Key('custom_item_loose_switch'),
              contentPadding: EdgeInsets.zero,
              title: Text(
                l10n.itemsCustomLooseToggle,
                style: const TextStyle(fontSize: 16),
              ),
              value: _isLoose,
              onChanged: (val) => setState(() => _isLoose = val),
            ),
            if (_isLoose) ...[
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: kStandardWeightStepsGrams.map((grams) {
                  return FilterChip(
                    label: Text(formatWeightStepLabel(grams)),
                    selected: _selectedWeights.contains(grams),
                    onSelected: (selected) {
                      setState(() {
                        if (selected) {
                          _selectedWeights.add(grams);
                        } else {
                          _selectedWeights.remove(grams);
                        }
                      });
                    },
                  );
                }).toList(),
              ),
              const SizedBox(height: 10),
            ],
            OutlinedButton.icon(
              key: const Key('custom_item_photo_button'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(48),
              ),
              onPressed: _submitting ? null : _pickPhoto,
              icon: Icon(
                _uploadedImageUrl != null
                    ? Icons.check_circle
                    : Icons.add_a_photo_outlined,
              ),
              label: Text(
                _uploadedImageUrl != null
                    ? l10n.itemsCustomPhotoSelected
                    : l10n.itemsCustomPhotoButton,
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('custom_item_save_button'),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF15803D),
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(54),
              ),
              onPressed: _submitting
                  ? null
                  : () => _save(l10n, effectiveCategories),
              child: Text(l10n.itemsCustomSaveButton),
            ),
          ],
        ),
      ),
    );
  }
}
