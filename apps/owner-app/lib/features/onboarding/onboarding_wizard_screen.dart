import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'onboarding_controller.dart';

class OnboardingWizardScreen extends ConsumerStatefulWidget {
  const OnboardingWizardScreen({super.key});

  @override
  ConsumerState<OnboardingWizardScreen> createState() =>
      _OnboardingWizardScreenState();
}

class _OnboardingWizardScreenState
    extends ConsumerState<OnboardingWizardScreen> {
  final _shopNameController = TextEditingController();
  final _taglineController = TextEditingController();
  final _addressController = TextEditingController();
  final _landmarkController = TextEditingController();
  final _cityController = TextEditingController(text: 'Bengaluru');
  final _pincodeController = TextEditingController();
  final _deliveryPincodesController = TextEditingController();
  final _minOrderController = TextEditingController(text: '0');
  final _deliveryFeeController = TextEditingController(text: '0');
  final _upiIdController = TextEditingController();
  final _upiPayeeNameController = TextEditingController();
  final _fssaiController = TextEditingController();

  @override
  void dispose() {
    _shopNameController.dispose();
    _taglineController.dispose();
    _addressController.dispose();
    _landmarkController.dispose();
    _cityController.dispose();
    _pincodeController.dispose();
    _deliveryPincodesController.dispose();
    _minOrderController.dispose();
    _deliveryFeeController.dispose();
    _upiIdController.dispose();
    _upiPayeeNameController.dispose();
    _fssaiController.dispose();
    super.dispose();
  }

  Future<void> _pickTime({
    required String currentHhMm,
    required void Function(String) onPicked,
  }) async {
    final parts = currentHhMm.split(':');
    final initial = TimeOfDay(
      hour: int.tryParse(parts.first) ?? 7,
      minute: parts.length > 1 ? (int.tryParse(parts[1]) ?? 0) : 0,
    );
    final picked = await showTimePicker(context: context, initialTime: initial);
    if (picked == null) return;
    final hh = picked.hour.toString().padLeft(2, '0');
    final mm = picked.minute.toString().padLeft(2, '0');
    onPicked('$hh:$mm');
  }

  Future<void> _handleNext() async {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.read(onboardingControllerProvider);
    final notifier = ref.read(onboardingControllerProvider.notifier);

    switch (state.currentStep) {
      case 0:
        if (state.shopName.trim().length < 2) {
          notifier.setValidationError(l10n.onboardingShopNameError);
          return;
        }
        notifier.goToStep(1);
        return;

      case 1:
        if (state.addressLine.trim().length < 4) {
          notifier.setValidationError(l10n.onboardingAddressError);
          return;
        }
        if (state.city.trim().length < 2) {
          notifier.setValidationError(l10n.onboardingCityError);
          return;
        }
        if (!isValidIndianPincode(state.pincode)) {
          notifier.setValidationError(l10n.onboardingPincodeError);
          return;
        }
        if (_deliveryPincodesController.text.trim().isEmpty) {
          _deliveryPincodesController.text = state.pincode.trim();
        }
        notifier.goToStep(2);
        return;

      case 2:
        if (!state.supportsPickup && !state.supportsDelivery) {
          notifier.setValidationError(l10n.onboardingFulfillmentRequiredError);
          return;
        }
        if (_upiPayeeNameController.text.trim().isEmpty &&
            state.shopName.trim().isNotEmpty) {
          _upiPayeeNameController.text = state.shopName.trim();
        }
        notifier.goToStep(3);
        return;

      case 3:
        final fssai = state.fssaiNumber.trim();
        if (fssai.isNotEmpty && !isValidFssaiNumber(fssai)) {
          notifier.setValidationError(l10n.onboardingFssaiError);
          return;
        }
        final localeCode = ref.read(authControllerProvider).localeCode;
        await notifier.submitStoreAndLoadCatalog(defaultLanguage: localeCode);
        return;

      case 4:
        await _handlePublish(skipCatalog: false);
        return;
    }
  }

  Future<void> _handlePublish({required bool skipCatalog}) async {
    final l10n = AppLocalizations.of(context)!;
    final store = await ref
        .read(onboardingControllerProvider.notifier)
        .publishShop(skipCatalog: skipCatalog);
    if (store == null || !mounted) {
      return;
    }
    await ref.read(authControllerProvider.notifier).completeOnboarding(store);
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(content: Text(l10n.onboardingShopPublishedMessage)),
    );
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final state = ref.watch(onboardingControllerProvider);
    final theme = Theme.of(context);
    final stepNumber = state.currentStep + 1;

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.onboardingTitle),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(32),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.onboardingStepProgress(
                    stepNumber,
                    OnboardingState.totalSteps,
                  ),
                  key: const Key('onboarding_step_progress'),
                  style: theme.textTheme.labelLarge,
                ),
                const SizedBox(height: 6),
                LinearProgressIndicator(
                  value: stepNumber / OnboardingState.totalSteps,
                  minHeight: 6,
                  borderRadius: BorderRadius.circular(4),
                ),
              ],
            ),
          ),
        ),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    _buildStepContent(l10n, state, theme),
                    if (state.errorMessage != null) ...[
                      const SizedBox(height: 16),
                      Container(
                        key: const Key('onboarding_error_banner'),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.errorContainer,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          state.errorMessage!,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: theme.colorScheme.onErrorContainer,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            _buildBottomBar(l10n, state),
          ],
        ),
      ),
    );
  }

  Widget _buildStepContent(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    switch (state.currentStep) {
      case 0:
        return _buildStep1ShopIdentity(l10n, state, theme);
      case 1:
        return _buildStep2Location(l10n, state, theme);
      case 2:
        return _buildStep3HoursAndFulfillment(l10n, state, theme);
      case 3:
        return _buildStep4PaymentsAndFssai(l10n, state, theme);
      default:
        return _buildStep5StarterCatalog(l10n, state, theme);
    }
  }

  Widget _buildStepHeader(
    ThemeData theme,
    String title,
    String subtitle,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          title,
          style: theme.textTheme.headlineSmall?.copyWith(
            fontWeight: FontWeight.bold,
          ),
        ),
        const SizedBox(height: 6),
        Text(
          subtitle,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: theme.colorScheme.onSurfaceVariant,
          ),
        ),
        const SizedBox(height: 20),
      ],
    );
  }

  Widget _buildStep1ShopIdentity(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildStepHeader(
          theme,
          l10n.onboardingStep1Title,
          l10n.onboardingStep1Subtitle,
        ),
        TextField(
          key: const Key('onboarding_shop_name_input'),
          controller: _shopNameController,
          onChanged: notifier.updateShopName,
          textCapitalization: TextCapitalization.words,
          decoration: InputDecoration(
            labelText: l10n.onboardingShopNameLabel,
            hintText: l10n.onboardingShopNameHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 10),
        Container(
          key: const Key('onboarding_slug_preview'),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
          decoration: BoxDecoration(
            color: theme.colorScheme.primaryContainer.withValues(alpha: 0.5),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            l10n.onboardingShopLinkPreview(state.slugPreview),
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w600,
              color: theme.colorScheme.onPrimaryContainer,
            ),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_tagline_input'),
          controller: _taglineController,
          onChanged: notifier.updateTagline,
          decoration: InputDecoration(
            labelText: l10n.onboardingShopTaglineLabel,
            hintText: l10n.onboardingShopTaglineHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 20),
        Text(l10n.onboardingShopPhotoLabel, style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        SizedBox(
          height: 50,
          child: OutlinedButton.icon(
            key: const Key('onboarding_pick_photo_button'),
            onPressed: notifier.pickShopPhoto,
            icon: const Icon(Icons.add_a_photo_outlined),
            label: Text(
              state.selectedPhoto == null
                  ? l10n.onboardingAddPhotoButton
                  : l10n.onboardingChangePhotoButton,
            ),
          ),
        ),
        if (state.selectedPhoto != null) ...[
          const SizedBox(height: 8),
          Text(
            l10n.onboardingPhotoSelected(state.selectedPhoto!.fileName),
            key: const Key('onboarding_photo_selected_label'),
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStep2Location(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildStepHeader(
          theme,
          l10n.onboardingStep2Title,
          l10n.onboardingStep2Subtitle,
        ),
        TextField(
          key: const Key('onboarding_address_input'),
          controller: _addressController,
          onChanged: notifier.updateAddressLine,
          maxLines: 2,
          decoration: InputDecoration(
            labelText: l10n.onboardingAddressLabel,
            hintText: l10n.onboardingAddressHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_landmark_input'),
          controller: _landmarkController,
          onChanged: notifier.updateLandmark,
          decoration: InputDecoration(
            labelText: l10n.onboardingLandmarkLabel,
            hintText: l10n.onboardingLandmarkHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_city_input'),
          controller: _cityController,
          onChanged: notifier.updateCity,
          decoration: InputDecoration(
            labelText: l10n.onboardingCityLabel,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_pincode_input'),
          controller: _pincodeController,
          onChanged: notifier.updatePincode,
          keyboardType: TextInputType.number,
          maxLength: 6,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: InputDecoration(
            labelText: l10n.onboardingPincodeLabel,
            border: const OutlineInputBorder(),
            counterText: '',
          ),
        ),
        const SizedBox(height: 16),
        SizedBox(
          height: 50,
          child: OutlinedButton.icon(
            key: const Key('onboarding_capture_gps_button'),
            onPressed: state.isBusy ? null : notifier.captureGpsPin,
            icon: const Icon(Icons.my_location),
            label: Text(l10n.onboardingCaptureGpsButton),
          ),
        ),
        if (state.gpsPin != null) ...[
          const SizedBox(height: 8),
          Text(
            l10n.onboardingGpsCaptured(
              state.gpsPin!.lat.toStringAsFixed(4),
              state.gpsPin!.lng.toStringAsFixed(4),
            ),
            key: const Key('onboarding_gps_saved_label'),
            style: theme.textTheme.bodyMedium?.copyWith(
              color: theme.colorScheme.primary,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildStep3HoursAndFulfillment(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildStepHeader(
          theme,
          l10n.onboardingStep3Title,
          l10n.onboardingStep3Subtitle,
        ),
        Card(
          margin: EdgeInsets.zero,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  l10n.onboardingDailyHoursSummary(
                    state.openTime,
                    state.closeTime,
                  ),
                  style: theme.textTheme.labelLarge,
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: OutlinedButton(
                        key: const Key('onboarding_open_time_button'),
                        onPressed: () => _pickTime(
                          currentHhMm: state.openTime,
                          onPicked: notifier.updateOpenTime,
                        ),
                        child: Text(
                          '${l10n.onboardingOpenTimeLabel}: ${state.openTime}',
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton(
                        key: const Key('onboarding_close_time_button'),
                        onPressed: () => _pickTime(
                          currentHhMm: state.closeTime,
                          onPicked: notifier.updateCloseTime,
                        ),
                        child: Text(
                          '${l10n.onboardingCloseTimeLabel}: ${state.closeTime}',
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 16),
        SwitchListTile(
          key: const Key('onboarding_pickup_switch'),
          contentPadding: EdgeInsets.zero,
          value: state.supportsPickup,
          onChanged: notifier.updateSupportsPickup,
          title: Text(l10n.onboardingSupportsPickup),
        ),
        SwitchListTile(
          key: const Key('onboarding_delivery_switch'),
          contentPadding: EdgeInsets.zero,
          value: state.supportsDelivery,
          onChanged: notifier.updateSupportsDelivery,
          title: Text(l10n.onboardingSupportsDelivery),
        ),
        if (state.supportsDelivery) ...[
          const SizedBox(height: 12),
          TextField(
            key: const Key('onboarding_delivery_pincodes_input'),
            controller: _deliveryPincodesController,
            onChanged: notifier.updateDeliveryPincodesCsv,
            decoration: InputDecoration(
              labelText: l10n.onboardingDeliveryPincodesLabel,
              border: const OutlineInputBorder(),
            ),
          ),
          const SizedBox(height: 14),
          Row(
            children: [
              Expanded(
                child: TextField(
                  key: const Key('onboarding_min_order_input'),
                  controller: _minOrderController,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (v) =>
                      notifier.updateMinOrderRupees(int.tryParse(v) ?? 0),
                  decoration: InputDecoration(
                    labelText: l10n.onboardingMinOrderLabel,
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: TextField(
                  key: const Key('onboarding_delivery_fee_input'),
                  controller: _deliveryFeeController,
                  keyboardType: TextInputType.number,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  onChanged: (v) =>
                      notifier.updateDeliveryFeeRupees(int.tryParse(v) ?? 0),
                  decoration: InputDecoration(
                    labelText: l10n.onboardingDeliveryFeeLabel,
                    border: const OutlineInputBorder(),
                  ),
                ),
              ),
            ],
          ),
        ],
      ],
    );
  }

  Widget _buildStep4PaymentsAndFssai(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildStepHeader(
          theme,
          l10n.onboardingStep4Title,
          l10n.onboardingStep4Subtitle,
        ),
        TextField(
          key: const Key('onboarding_upi_id_input'),
          controller: _upiIdController,
          onChanged: notifier.updateUpiId,
          decoration: InputDecoration(
            labelText: l10n.onboardingUpiIdLabel,
            hintText: l10n.onboardingUpiIdHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_upi_payee_input'),
          controller: _upiPayeeNameController,
          onChanged: notifier.updateUpiPayeeName,
          decoration: InputDecoration(
            labelText: l10n.onboardingUpiPayeeNameLabel,
            hintText: l10n.onboardingUpiPayeeNameHint,
            border: const OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 16),
        TextField(
          key: const Key('onboarding_fssai_input'),
          controller: _fssaiController,
          onChanged: notifier.updateFssaiNumber,
          keyboardType: TextInputType.number,
          maxLength: 14,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: InputDecoration(
            labelText: l10n.onboardingFssaiLabel,
            hintText: l10n.onboardingFssaiHint,
            border: const OutlineInputBorder(),
            counterText: '',
          ),
        ),
      ],
    );
  }

  Widget _buildStep5StarterCatalog(
    AppLocalizations l10n,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    final categories = state.availableCategories;
    final items = state.filteredCatalogItems;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _buildStepHeader(
          theme,
          l10n.onboardingStep5Title,
          l10n.onboardingStep5Subtitle,
        ),
        Text(l10n.onboardingDiscountLabel, style: theme.textTheme.labelLarge),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          runSpacing: 8,
          children: [0, 2, 5, 10].map((percent) {
            return ChoiceChip(
              key: Key('onboarding_discount_$percent'),
              label: Text(
                percent == 0
                    ? l10n.onboardingDiscountMrp
                    : l10n.onboardingDiscountPercent(percent),
              ),
              selected: state.discountPercent == percent,
              onSelected: (_) => notifier.setDiscountPercent(percent),
            );
          }).toList(),
        ),
        if (categories.isNotEmpty) ...[
          const SizedBox(height: 16),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                FilterChip(
                  label: Text(l10n.onboardingCategoryAll),
                  selected: state.selectedCategoryId == null,
                  onSelected: (_) => notifier.selectCategory(null),
                ),
                const SizedBox(width: 8),
                ...categories.map(
                  (cat) => Padding(
                    padding: const EdgeInsets.only(right: 8),
                    child: FilterChip(
                      label: Text(cat.nameEn),
                      selected: state.selectedCategoryId == cat.id,
                      onSelected: (_) => notifier.selectCategory(cat.id),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
        const SizedBox(height: 14),
        Text(
          l10n.onboardingSelectedItemsCount(
            state.selectedMasterProductIds.length,
          ),
          key: const Key('onboarding_selected_count'),
          style: theme.textTheme.labelLarge?.copyWith(
            color: theme.colorScheme.primary,
          ),
        ),
        const SizedBox(height: 12),
        if (state.isLoadingCatalog)
          const Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: CircularProgressIndicator(),
            ),
          )
        else if (items.isEmpty)
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Text(l10n.onboardingCatalogEmpty),
            ),
          )
        else
          ...items.map((item) => _buildCatalogItemCard(item, state, theme)),
        const SizedBox(height: 12),
        TextButton(
          key: const Key('onboarding_skip_catalog_button'),
          onPressed: state.isBusy
              ? null
              : () => _handlePublish(skipCatalog: true),
          child: Text(l10n.onboardingSkipCatalogButton),
        ),
      ],
    );
  }

  Widget _buildCatalogItemCard(
    MasterCatalogItem item,
    OnboardingState state,
    ThemeData theme,
  ) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    final isSelected = state.selectedMasterProductIds.contains(item.id);
    final sellingPricePaise = computeDiscountedPricePaise(
      item.mrpPaise,
      state.discountPercent,
    );

    return Card(
      margin: const EdgeInsets.only(bottom: 10),
      child: CheckboxListTile(
        key: Key('onboarding_item_${item.id}'),
        value: isSelected,
        onChanged: (_) => notifier.toggleProductSelection(item.id),
        title: Text(
          item.nameEn,
          style: theme.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w600,
          ),
        ),
        subtitle: Text(
          '${item.packSizeLabel.isNotEmpty ? '${item.packSizeLabel} • ' : ''}'
          '${formatInrFromPaise(sellingPricePaise)}'
          '${state.discountPercent > 0 ? ' (MRP ${formatInrFromPaise(item.mrpPaise)})' : ''}',
        ),
        secondary: CircleAvatar(
          backgroundColor: theme.colorScheme.secondaryContainer,
          child: Icon(
            Icons.shopping_basket_outlined,
            color: theme.colorScheme.onSecondaryContainer,
          ),
        ),
      ),
    );
  }

  Widget _buildBottomBar(AppLocalizations l10n, OnboardingState state) {
    final notifier = ref.read(onboardingControllerProvider.notifier);
    final canGoBack =
        state.currentStep > 0 && !(state.currentStep == 4 && state.createdStore != null);

    String primaryLabel;
    if (state.currentStep == 3) {
      primaryLabel = state.isBusy
          ? l10n.onboardingSavingShop
          : l10n.onboardingSaveAndContinueItems;
    } else if (state.currentStep == 4) {
      primaryLabel = state.isBusy
          ? l10n.onboardingPublishingShop
          : l10n.onboardingPublishShopButton;
    } else {
      primaryLabel = l10n.onboardingNextButton;
    }

    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
      child: Row(
        children: [
          if (canGoBack) ...[
            SizedBox(
              height: 54,
              child: OutlinedButton(
                key: const Key('onboarding_back_button'),
                onPressed: state.isBusy ? null : notifier.goToPreviousStep,
                child: Text(l10n.onboardingBackButton),
              ),
            ),
            const SizedBox(width: 12),
          ],
          Expanded(
            child: SizedBox(
              height: 54,
              child: FilledButton(
                key: const Key('onboarding_primary_button'),
                onPressed: state.isBusy ? null : _handleNext,
                child: Text(
                  primaryLabel,
                  style: const TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
