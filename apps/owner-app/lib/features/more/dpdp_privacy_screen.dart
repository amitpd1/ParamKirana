import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/providers/app_providers.dart';

class DpdpPrivacyScreen extends ConsumerStatefulWidget {
  const DpdpPrivacyScreen({super.key});

  @override
  ConsumerState<DpdpPrivacyScreen> createState() => _DpdpPrivacyScreenState();
}

class _DpdpPrivacyScreenState extends ConsumerState<DpdpPrivacyScreen> {
  bool _deletionRequested = false;

  Future<void> _exportShopData(AppLocalizations l10n) async {
    final auth = ref.read(authControllerProvider);
    final store = auth.storeOverview?.store;
    final itemsCount = ref.read(itemsControllerProvider).items.length;
    final ordersCount = ref.read(ordersControllerProvider).orders.length;

    final exportPayload = {
      'exportedAtUtc': DateTime.now().toUtc().toIso8601String(),
      'consentVersion': '1.0',
      'ownerPhoneMasked': auth.session?.user.phoneMasked ?? 'XXXXXX',
      'store': store == null
          ? null
          : {
              'id': store.id,
              'name': store.name,
              'slug': store.slug,
              'addressLine': store.addressLine,
              'city': store.city,
              'pincode': store.pincode,
              'upiId': store.upiId,
              'fssaiNumber': store.fssaiNumber,
            },
      'cachedItemsCount': itemsCount,
      'cachedOrdersTodayCount': ordersCount,
    };

    await Clipboard.setData(
      ClipboardData(text: const JsonEncoder.withIndent('  ').convert(exportPayload)),
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.dpdpExportCopiedToast)));
  }

  Future<void> _clearLocalCache(AppLocalizations l10n) async {
    await ref.read(ownerDatabaseProvider).clearAllLocalData();
    unawaited(ref.read(itemsControllerProvider.notifier).refreshFromServer());
    unawaited(ref.read(ordersControllerProvider.notifier).refreshOrders());
    if (!mounted) return;
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.dpdpCacheClearedToast)));
  }

  Future<void> _requestDeletion(AppLocalizations l10n) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: Text(l10n.dpdpDeleteDialogTitle),
        content: Text(l10n.dpdpDeleteDialogBody),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text(l10n.orderActionCancel),
          ),
          FilledButton(
            key: const Key('dpdp_delete_confirm_button'),
            style: FilledButton.styleFrom(
              backgroundColor: Colors.red.shade700,
              foregroundColor: Colors.white,
            ),
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text(l10n.dpdpDeleteConfirmButton),
          ),
        ],
      ),
    );

    if (confirmed != true || !mounted) return;
    setState(() => _deletionRequested = true);
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(l10n.dpdpDeleteSubmittedToast)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.dpdpScreenTitle)),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 40),
          children: [
            Card(
              margin: EdgeInsets.zero,
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(
                          Icons.verified_user_outlined,
                          color: Color(0xFF0F766E),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            l10n.dpdpMinimalDataHeading,
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      l10n.dpdpMinimalDataBody,
                      style: const TextStyle(fontSize: 15, height: 1.45),
                    ),
                    const SizedBox(height: 12),
                    Chip(
                      avatar: const Icon(
                        Icons.check_circle,
                        size: 18,
                        color: Color(0xFF15803D),
                      ),
                      label: Text(l10n.dpdpConsentBadge),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),
            FilledButton.tonalIcon(
              key: const Key('dpdp_export_button'),
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: () => unawaited(_exportShopData(l10n)),
              icon: const Icon(Icons.download_outlined),
              label: Text(l10n.dpdpExportButton),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              key: const Key('dpdp_clear_cache_button'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: () => unawaited(_clearLocalCache(l10n)),
              icon: const Icon(Icons.cleaning_services_outlined),
              label: Text(l10n.dpdpClearCacheButton),
            ),
            const SizedBox(height: 20),
            OutlinedButton.icon(
              key: const Key('dpdp_delete_account_button'),
              style: OutlinedButton.styleFrom(
                foregroundColor: Colors.red.shade700,
                side: BorderSide(color: Colors.red.shade700),
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed: _deletionRequested
                  ? null
                  : () => unawaited(_requestDeletion(l10n)),
              icon: const Icon(Icons.delete_forever_outlined),
              label: Text(l10n.dpdpDeleteAccountButton),
            ),
            if (_deletionRequested) ...[
              const SizedBox(height: 12),
              Container(
                key: const Key('dpdp_delete_requested_banner'),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF3C7),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFD97706)),
                ),
                child: Text(
                  l10n.dpdpDeleteSubmittedToast,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF78350F),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
