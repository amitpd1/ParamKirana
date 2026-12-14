import 'package:flutter/material.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';

class EditShopProfileScreen extends ConsumerStatefulWidget {
  const EditShopProfileScreen({super.key});

  @override
  ConsumerState<EditShopProfileScreen> createState() =>
      _EditShopProfileScreenState();
}

class _EditShopProfileScreenState extends ConsumerState<EditShopProfileScreen> {
  late final TextEditingController _nameController;
  late final TextEditingController _taglineController;
  late final TextEditingController _addressController;
  late final TextEditingController _landmarkController;
  late final TextEditingController _pincodeController;
  late final TextEditingController _openTimeController;
  late final TextEditingController _closeTimeController;
  late final TextEditingController _deliveryPincodesController;
  late final TextEditingController _minOrderController;
  late final TextEditingController _deliveryFeeController;
  late final TextEditingController _upiIdController;
  late final TextEditingController _upiPayeeController;
  late final TextEditingController _fssaiController;

  late bool _supportsPickup;
  late bool _supportsDelivery;
  String? _errorMessage;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final store = ref.read(authControllerProvider).storeOverview?.store;
    final hours = store?.hours ?? StoreHours.defaultHours;
    _nameController = TextEditingController(text: store?.name ?? '');
    _taglineController = TextEditingController(text: store?.tagline ?? '');
    _addressController = TextEditingController(text: store?.addressLine ?? '');
    _landmarkController = TextEditingController(text: store?.landmark ?? '');
    _pincodeController = TextEditingController(text: store?.pincode ?? '');
    _openTimeController = TextEditingController(text: hours.mon.openTime);
    _closeTimeController = TextEditingController(text: hours.mon.closeTime);
    _deliveryPincodesController = TextEditingController(
      text: (store?.deliveryPincodes ?? const <String>[]).join(', '),
    );
    _minOrderController = TextEditingController(
      text: ((store?.minOrderPaise ?? 0) ~/ 100).toString(),
    );
    _deliveryFeeController = TextEditingController(
      text: ((store?.deliveryFeePaise ?? 0) ~/ 100).toString(),
    );
    _upiIdController = TextEditingController(text: store?.upiId ?? '');
    _upiPayeeController =
        TextEditingController(text: store?.upiPayeeName ?? '');
    _fssaiController = TextEditingController(text: store?.fssaiNumber ?? '');
    _supportsPickup = store?.supportsPickup ?? true;
    _supportsDelivery = store?.supportsDelivery ?? true;
  }

  @override
  void dispose() {
    _nameController.dispose();
    _taglineController.dispose();
    _addressController.dispose();
    _landmarkController.dispose();
    _pincodeController.dispose();
    _openTimeController.dispose();
    _closeTimeController.dispose();
    _deliveryPincodesController.dispose();
    _minOrderController.dispose();
    _deliveryFeeController.dispose();
    _upiIdController.dispose();
    _upiPayeeController.dispose();
    _fssaiController.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final l10n = AppLocalizations.of(context)!;
    final name = _nameController.text.trim();
    final address = _addressController.text.trim();
    final pincode = _pincodeController.text.trim();
    final fssai = _fssaiController.text.trim();

    if (name.length < 2) {
      setState(() => _errorMessage = l10n.onboardingShopNameError);
      return;
    }
    if (address.length < 4 || !RegExp(r'^\d{6}$').hasMatch(pincode)) {
      setState(() => _errorMessage = l10n.onboardingPincodeError);
      return;
    }
    if (fssai.isNotEmpty && !RegExp(r'^\d{14}$').hasMatch(fssai)) {
      setState(() => _errorMessage = l10n.onboardingFssaiError);
      return;
    }

    final minOrderRupees = int.tryParse(_minOrderController.text.trim()) ?? 0;
    final deliveryFeeRupees =
        int.tryParse(_deliveryFeeController.text.trim()) ?? 0;
    final deliveryPincodes = _deliveryPincodesController.text
        .split(',')
        .map((p) => p.trim())
        .where((p) => RegExp(r'^\d{6}$').hasMatch(p))
        .toList();

    final openTime = _openTimeController.text.trim().isEmpty
        ? '07:00'
        : _openTimeController.text.trim();
    final closeTime = _closeTimeController.text.trim().isEmpty
        ? '22:00'
        : _closeTimeController.text.trim();

    final baseHours =
        ref.read(authControllerProvider).storeOverview?.store.hours ??
            StoreHours.defaultHours;
    final updatedHours = baseHours.applyTimesToOpenDays(
      openTime: openTime,
      closeTime: closeTime,
    );

    final patch = <String, dynamic>{
      'name': name,
      'tagline': _taglineController.text.trim().isEmpty
          ? null
          : _taglineController.text.trim(),
      'addressLine': address,
      'landmark': _landmarkController.text.trim().isEmpty
          ? null
          : _landmarkController.text.trim(),
      'pincode': pincode,
      'hoursJson': updatedHours.toJson(),
      'supportsPickup': _supportsPickup,
      'supportsDelivery': _supportsDelivery,
      'deliveryPincodes':
          deliveryPincodes.isEmpty ? [pincode] : deliveryPincodes,
      'minOrderPaise': minOrderRupees * 100,
      'deliveryFeePaise': deliveryFeeRupees * 100,
      'upiId': _upiIdController.text.trim().isEmpty
          ? null
          : _upiIdController.text.trim(),
      'upiPayeeName': _upiPayeeController.text.trim().isEmpty
          ? null
          : _upiPayeeController.text.trim(),
      'fssaiNumber': fssai.isEmpty ? null : fssai,
    };

    setState(() {
      _saving = true;
      _errorMessage = null;
    });

    final err = await ref
        .read(authControllerProvider.notifier)
        .updateStoreProfile(patch);

    if (!mounted) return;
    if (err != null) {
      setState(() {
        _saving = false;
        _errorMessage = err;
      });
      return;
    }

    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.editShopSavedToast)));
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.editShopScreenTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
          children: [
            if (_errorMessage != null) ...[
              Container(
                key: const Key('edit_shop_error_banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEE2E2),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFDC2626)),
                ),
                child: Text(
                  _errorMessage!,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFF991B1B),
                  ),
                ),
              ),
              const SizedBox(height: 12),
            ],
            TextField(
              key: const Key('edit_shop_name_input'),
              controller: _nameController,
              decoration: InputDecoration(
                labelText: l10n.onboardingShopNameLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_tagline_input'),
              controller: _taglineController,
              decoration: InputDecoration(
                labelText: l10n.onboardingShopTaglineLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_address_input'),
              controller: _addressController,
              decoration: InputDecoration(
                labelText: l10n.onboardingAddressLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_landmark_input'),
              controller: _landmarkController,
              decoration: InputDecoration(
                labelText: l10n.onboardingLandmarkLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_pincode_input'),
              controller: _pincodeController,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: l10n.onboardingPincodeLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 14),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('edit_shop_open_time_input'),
                    controller: _openTimeController,
                    decoration: InputDecoration(
                      labelText: l10n.editShopHoursOpenLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: const Key('edit_shop_close_time_input'),
                    controller: _closeTimeController,
                    decoration: InputDecoration(
                      labelText: l10n.editShopHoursCloseLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(l10n.onboardingSupportsPickup),
              value: _supportsPickup,
              onChanged: (val) => setState(() => _supportsPickup = val),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: Text(l10n.onboardingSupportsDelivery),
              value: _supportsDelivery,
              onChanged: (val) => setState(() => _supportsDelivery = val),
            ),
            const SizedBox(height: 8),
            TextField(
              key: const Key('edit_shop_delivery_pincodes_input'),
              controller: _deliveryPincodesController,
              decoration: InputDecoration(
                labelText: l10n.editShopDeliveryPincodesLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('edit_shop_min_order_input'),
                    controller: _minOrderController,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: l10n.onboardingMinOrderLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: const Key('edit_shop_delivery_fee_input'),
                    controller: _deliveryFeeController,
                    keyboardType: TextInputType.number,
                    decoration: InputDecoration(
                      labelText: l10n.onboardingDeliveryFeeLabel,
                      border: const OutlineInputBorder(),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            TextField(
              key: const Key('edit_shop_upi_input'),
              controller: _upiIdController,
              decoration: InputDecoration(
                labelText: l10n.onboardingUpiIdLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_upi_payee_input'),
              controller: _upiPayeeController,
              decoration: InputDecoration(
                labelText: l10n.onboardingUpiPayeeNameLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('edit_shop_fssai_input'),
              controller: _fssaiController,
              keyboardType: TextInputType.number,
              decoration: InputDecoration(
                labelText: l10n.onboardingFssaiLabel,
                border: const OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 20),
            FilledButton.icon(
              key: const Key('edit_shop_save_button'),
              style: FilledButton.styleFrom(
                backgroundColor: const Color(0xFF15803D),
                foregroundColor: Colors.white,
                minimumSize: const Size.fromHeight(56),
              ),
              onPressed: _saving ? null : _save,
              icon: const Icon(Icons.save_outlined),
              label: Text(l10n.editShopSaveButton),
            ),
          ],
        ),
      ),
    );
  }
}
