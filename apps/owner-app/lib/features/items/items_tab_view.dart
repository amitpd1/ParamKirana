import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'add_item_sheets.dart';
import 'price_keypad_sheet.dart';
import 'weight_steps_sheet.dart';

class ItemsTabView extends ConsumerStatefulWidget {
  const ItemsTabView({super.key});

  @override
  ConsumerState<ItemsTabView> createState() => _ItemsTabViewState();
}

class _ItemsTabViewState extends ConsumerState<ItemsTabView> {
  final TextEditingController _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _editPrice(StoreProductDto item) async {
    final l10n = AppLocalizations.of(context)!;
    final nextPaise = await showPriceKeypadSheet(context, item: item);
    if (nextPaise == null || !mounted) return;
    await ref
        .read(itemsControllerProvider.notifier)
        .updatePrice(item, nextPaise);
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.itemsPriceSavedOfflineToast)));
  }

  Future<void> _editWeights(StoreProductDto item) async {
    final nextSteps = await showWeightStepsSheet(context, item: item);
    if (nextSteps == null || !mounted) return;
    await ref
        .read(itemsControllerProvider.notifier)
        .updateWeightSteps(item, nextSteps);
  }

  Future<void> _toggleStock(StoreProductDto item, bool value) async {
    await ref.read(itemsControllerProvider.notifier).toggleStock(item, value);
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(itemsControllerProvider);
    final controller = ref.read(itemsControllerProvider.notifier);

    return Column(
      children: [
        if (state.pendingSyncCount > 0)
          Container(
            key: const Key('items_pending_sync_banner'),
            width: double.infinity,
            color: const Color(0xFFDBEAFE),
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Row(
              children: [
                const Icon(
                  Icons.cloud_upload_outlined,
                  size: 18,
                  color: Color(0xFF1D4ED8),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    l10n.pendingSyncBanner(state.pendingSyncCount),
                    style: const TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w700,
                      color: Color(0xFF1E3A8A),
                    ),
                  ),
                ),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
          child: Column(
            children: [
              TextField(
                key: const Key('items_search_input'),
                controller: _searchController,
                decoration: InputDecoration(
                  hintText: l10n.itemsSearchHint,
                  prefixIcon: const Icon(Icons.search),
                  suffixIcon: state.searchQuery.isNotEmpty
                      ? IconButton(
                          onPressed: () {
                            _searchController.clear();
                            unawaited(controller.setSearchQuery(''));
                          },
                          icon: const Icon(Icons.clear),
                        )
                      : null,
                  border: OutlineInputBorder(
                    borderRadius: BorderRadius.circular(12),
                  ),
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 14,
                  ),
                ),
                onChanged: (q) => unawaited(controller.setSearchQuery(q)),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: FilledButton.tonalIcon(
                      key: const Key('items_add_from_catalog_button'),
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      onPressed: () =>
                          unawaited(showAddFromMasterCatalogSheet(context)),
                      icon: const Icon(Icons.library_add_outlined),
                      label: Text(l10n.itemsAddFromCatalogButton),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      key: const Key('items_add_custom_button'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      onPressed: () =>
                          unawaited(showAddCustomItemSheet(context)),
                      icon: const Icon(Icons.add_circle_outline),
                      label: Text(l10n.itemsAddCustomButton),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        if (state.allCategories.length > 1)
          SizedBox(
            height: 44,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              children: [
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: ChoiceChip(
                    label: Text(l10n.itemsAllCategories),
                    selected: state.selectedCategoryId == null,
                    onSelected: (_) =>
                        unawaited(controller.setCategoryFilter(null)),
                  ),
                ),
                for (final cat in state.allCategories)
                  Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: ChoiceChip(
                      label: Text(cat.name),
                      selected: state.selectedCategoryId == cat.id,
                      onSelected: (_) =>
                          unawaited(controller.setCategoryFilter(cat.id)),
                    ),
                  ),
              ],
            ),
          ),
        const SizedBox(height: 6),
        Expanded(
          child: RefreshIndicator(
            onRefresh: controller.refreshFromServer,
            child: state.items.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24),
                    children: [
                      const SizedBox(height: 36),
                      Icon(
                        Icons.inventory_2_outlined,
                        size: 56,
                        color: Theme.of(context).colorScheme.outline,
                      ),
                      const SizedBox(height: 12),
                      Text(
                        state.searchQuery.isNotEmpty
                            ? l10n.itemsNoSearchMatches
                            : l10n.itemsEmptyMessage,
                        textAlign: TextAlign.center,
                        style: const TextStyle(fontSize: 16, height: 1.4),
                      ),
                    ],
                  )
                : ListView.separated(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 88),
                    itemCount: state.items.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final item = state.items[index];
                      return _StoreItemCard(
                        item: item,
                        onTapPrice: () => unawaited(_editPrice(item)),
                        onToggleStock: (val) =>
                            unawaited(_toggleStock(item, val)),
                        onEditWeights: item.isLoose
                            ? () => unawaited(_editWeights(item))
                            : null,
                      );
                    },
                  ),
          ),
        ),
      ],
    );
  }
}

class _StoreItemCard extends StatelessWidget {
  const _StoreItemCard({
    required this.item,
    required this.onTapPrice,
    required this.onToggleStock,
    this.onEditWeights,
  });

  final StoreProductDto item;
  final VoidCallback onTapPrice;
  final ValueChanged<bool> onToggleStock;
  final VoidCallback? onEditWeights;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Card(
      key: Key('item_card_${item.id}'),
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(
          color: item.inStock
              ? Theme.of(context).colorScheme.outlineVariant
              : const Color(0xFFFCA5A5),
        ),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        item.nameEn,
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                          color: item.inStock
                              ? null
                              : Theme.of(context).colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Wrap(
                        spacing: 8,
                        runSpacing: 4,
                        children: [
                          if (item.packSizeLabel != null &&
                              item.packSizeLabel!.isNotEmpty)
                            Text(
                              item.packSizeLabel!,
                              style: TextStyle(
                                fontSize: 14,
                                color: Theme.of(context)
                                    .colorScheme
                                    .onSurfaceVariant,
                              ),
                            ),
                          if (item.mrpPaise > 0)
                            Text(
                              l10n.itemsMrpLabel(
                                formatInrFromPaise(item.mrpPaise),
                              ),
                              style: TextStyle(
                                fontSize: 14,
                                color: Theme.of(context)
                                    .colorScheme
                                    .onSurfaceVariant,
                              ),
                            ),
                          if (item.isPendingReview)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 8,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFEF3C7),
                                borderRadius: BorderRadius.circular(6),
                              ),
                              child: Text(
                                l10n.itemsPendingReviewBadge,
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: Color(0xFF92400E),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 8),
                Column(
                  children: [
                    Switch(
                      key: Key('item_stock_switch_${item.id}'),
                      value: item.inStock,
                      onChanged: onToggleStock,
                    ),
                    Text(
                      item.inStock
                          ? l10n.itemsInStockLabel
                          : l10n.itemsOutOfStockLabel,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: item.inStock
                            ? const Color(0xFF15803D)
                            : const Color(0xFFB91C1C),
                      ),
                    ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                FilledButton.tonalIcon(
                  key: Key('item_price_button_${item.id}'),
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(124, 48),
                    backgroundColor: item.priceExceedsMrp
                        ? const Color(0xFFFEF3C7)
                        : const Color(0xFFCCFBF1),
                    foregroundColor: item.priceExceedsMrp
                        ? const Color(0xFF92400E)
                        : const Color(0xFF115E59),
                  ),
                  onPressed: onTapPrice,
                  icon: const Icon(Icons.edit, size: 18),
                  label: Text(
                    formatInrFromPaise(item.pricePaise),
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
                if (onEditWeights != null) ...[
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton(
                      key: Key('item_weights_button_${item.id}'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 48),
                      ),
                      onPressed: onEditWeights,
                      child: Text(
                        l10n.itemsLooseWeightsButton(
                          (item.weightStepsGrams.isEmpty
                                  ? const [250, 500, 1000]
                                  : item.weightStepsGrams)
                              .map(formatWeightStepLabel)
                              .join(', '),
                        ),
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ],
        ),
      ),
    );
  }
}
