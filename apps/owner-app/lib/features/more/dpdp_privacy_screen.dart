import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/network/owner_api_client.dart';
import '../../core/providers/app_providers.dart';

class DpdpPrivacyScreen extends ConsumerStatefulWidget {
  const DpdpPrivacyScreen({super.key});

  @override
  ConsumerState<DpdpPrivacyScreen> createState() => _DpdpPrivacyScreenState();
}

class _DpdpPrivacyScreenState extends ConsumerState<DpdpPrivacyScreen> {
  bool _isBusy = false;

  Future<void> _exportShopData(AppLocalizations l10n) async {
    if (_isBusy) return;
    setState(() => _isBusy = true);
    try {
      final exportPayload =
          await ref.read(authControllerProvider.notifier).exportPersonalData();
      await Clipboard.setData(
        ClipboardData(
          text: const JsonEncoder.withIndent('  ').convert(exportPayload),
        ),
      );
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.dpdpExportCopiedToast)));
    } on OwnerApiException catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(err.message)));
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.genericErrorTryAgain)));
    } finally {
      if (mounted) {
        setState(() => _isBusy = false);
      }
    }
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
    if (_isBusy) return;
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
    setState(() => _isBusy = true);
    try {
      await ref.read(authControllerProvider.notifier).deleteAccount();
      if (!mounted) return;
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.dpdpDeleteSubmittedToast)));
      Navigator.of(context).popUntil((route) => route.isFirst);
    } on OwnerApiException catch (err) {
      if (!mounted) return;
      setState(() => _isBusy = false);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(err.message)));
    } catch (err) {
      ref.read(safeLoggerProvider).warn('DPDP account deletion failed', {
        'err': err.toString(),
      });
      if (!mounted) return;
      setState(() => _isBusy = false);
      ScaffoldMessenger.of(context)
        ..hideCurrentSnackBar()
        ..showSnackBar(SnackBar(content: Text(l10n.genericErrorTryAgain)));
    }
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
              onPressed: _isBusy ? null : () => unawaited(_exportShopData(l10n)),
              icon: const Icon(Icons.download_outlined),
              label: Text(l10n.dpdpExportButton),
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              key: const Key('dpdp_clear_cache_button'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
              ),
              onPressed:
                  _isBusy ? null : () => unawaited(_clearLocalCache(l10n)),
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
              onPressed:
                  _isBusy ? null : () => unawaited(_requestDeletion(l10n)),
              icon: const Icon(Icons.delete_forever_outlined),
              label: Text(l10n.dpdpDeleteAccountButton),
            ),
          ],
        ),
      ),
    );
  }
}
