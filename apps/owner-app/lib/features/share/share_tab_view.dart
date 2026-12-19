import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_gen/gen_l10n/app_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/config/app_config.dart';
import '../../core/formatters/indian_formatters.dart';
import '../../core/models/owner_models.dart';
import '../../core/providers/app_providers.dart';
import 'qr_matrix_encoder.dart';
import 'qr_poster_generator.dart';

class ShareTabView extends ConsumerStatefulWidget {
  const ShareTabView({super.key});

  @override
  ConsumerState<ShareTabView> createState() => _ShareTabViewState();
}

class _ShareTabViewState extends ConsumerState<ShareTabView> {
  TodayStoreSummary? _liveSummary;
  bool _generatingPoster = false;
  int? _lastPosterBytesLength;

  @override
  void initState() {
    super.initState();
    Future.microtask(_loadDailySummary);
  }

  Future<void> _loadDailySummary() async {
    try {
      final summary = await ref
          .read(ownerApiProvider)
          .getDailySummary(dateIst: istDateYyyyMmDd());
      if (!mounted) return;
      setState(() => _liveSummary = summary);
    } catch (_) {
      // Falls back cleanly to storeOverview.todaySummary.
    }
  }

  Future<void> _copyShopLink(String shopUrl, AppLocalizations l10n) async {
    await Clipboard.setData(ClipboardData(text: shopUrl));
    if (!mounted) return;
    _showToast(l10n.shareLinkCopiedToast);
  }

  Future<void> _shareOnWhatsApp(
    String shopName,
    String shopUrl,
    AppLocalizations l10n,
  ) async {
    final message = l10n.shareWhatsAppMessage(shopName, shopUrl);
    final launched = await ref.read(orderShareServiceProvider).shareWhatsAppText(
          text: message,
          subject: shopName,
        );
    if (!mounted) return;
    if (!launched) {
      _showToast(l10n.shareWhatsAppCopiedFallback);
    }
  }

  Future<void> _generateAndSharePoster(
    String shopName,
    String slug,
    String shopUrl,
    AppLocalizations l10n,
  ) async {
    if (_generatingPoster) return;
    setState(() => _generatingPoster = true);
    try {
      final pngBytes = await QrPosterGenerator.generatePosterPng(
        storeName: shopName,
        storeUrl: shopUrl,
        scanCaption: l10n.shareQrPosterScanCaption,
      );
      if (!mounted) return;
      setState(() {
        _lastPosterBytesLength = pngBytes.length;
        _generatingPoster = false;
      });
      await ref.read(orderShareServiceProvider).sharePngPoster(
            pngBytes: pngBytes,
            fileName: 'paramkirana-$slug-qr-poster.png',
            caption: l10n.shareWhatsAppMessage(shopName, shopUrl),
          );
      if (!mounted) return;
      final sizeKb = (pngBytes.length / 1024).ceil();
      _showToast(l10n.shareQrPosterReadyToast(sizeKb));
    } catch (_) {
      if (!mounted) return;
      setState(() => _generatingPoster = false);
      _showToast(l10n.genericErrorTryAgain);
    }
  }

  void _showToast(String message) {
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(message)));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final overview = ref.watch(authControllerProvider).storeOverview;
    final store = overview?.store;
    final shopName = store?.name ?? l10n.appTitle;
    final slug = store?.slug ?? 'my-kirana';
    final displayLink = AppConfig.storeDisplayLink(slug);
    final fullUrl = AppConfig.storeUrl(slug);
    final summary = _liveSummary ?? overview?.todaySummary;

    return RefreshIndicator(
      onRefresh: _loadDailySummary,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        children: [
          // 1. Daily Summary Card
          _DailySummaryCard(summary: summary),
          const SizedBox(height: 14),

          // 2. Store Link & WhatsApp Share Card
          Card(
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.shareShopLinkHeading,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.shareShopLinkSubtitle,
                    style: TextStyle(
                      fontSize: 15,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Container(
                    key: const Key('share_store_link_box'),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFF0FDFA),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: const Color(0xFF99F6E4)),
                    ),
                    child: Text(
                      displayLink,
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF115E59),
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          key: const Key('share_copy_link_button'),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(50),
                          ),
                          onPressed: () =>
                              unawaited(_copyShopLink(fullUrl, l10n)),
                          icon: const Icon(Icons.copy),
                          label: Text(l10n.shareCopyLinkButton),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton.icon(
                          key: const Key('share_whatsapp_button'),
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFF15803D),
                            foregroundColor: Colors.white,
                            minimumSize: const Size.fromHeight(50),
                          ),
                          onPressed: () => unawaited(
                            _shareOnWhatsApp(shopName, fullUrl, l10n),
                          ),
                          icon: const Icon(Icons.share),
                          label: Text(l10n.shareWhatsAppButton),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 14),

          // 3. Printable QR Poster Card
          Card(
            key: const Key('share_qr_poster_card'),
            margin: EdgeInsets.zero,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    l10n.shareQrPosterHeading,
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    l10n.shareQrPosterSubtitle,
                    style: TextStyle(
                      fontSize: 15,
                      color: Theme.of(context).colorScheme.onSurfaceVariant,
                    ),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: const Color(0xFF0F766E),
                        width: 2,
                      ),
                    ),
                    child: Column(
                      children: [
                        Text(
                          shopName,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w900,
                            color: Color(0xFF0F766E),
                          ),
                        ),
                        const SizedBox(height: 12),
                        QrCodeWidget(
                          key: const Key('share_qr_code_widget'),
                          data: fullUrl,
                          dimension: 200,
                        ),
                        const SizedBox(height: 10),
                        Text(
                          l10n.shareQrPosterScanCaption,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF115E59),
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          displayLink,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            fontSize: 14,
                            fontWeight: FontWeight.w600,
                            color: Color(0xFF374151),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.icon(
                    key: const Key('share_generate_qr_poster_button'),
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0F766E),
                      foregroundColor: Colors.white,
                      minimumSize: const Size.fromHeight(54),
                    ),
                    onPressed: _generatingPoster
                        ? null
                        : () => unawaited(
                              _generateAndSharePoster(
                                shopName,
                                slug,
                                fullUrl,
                                l10n,
                              ),
                            ),
                    icon: const Icon(Icons.print_outlined),
                    label: Text(
                      _generatingPoster
                          ? l10n.shareQrGeneratingButton
                          : l10n.shareQrGenerateButton,
                    ),
                  ),
                  if (_lastPosterBytesLength != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      l10n.shareQrPosterReadyToast(
                        (_lastPosterBytesLength! / 1024).ceil(),
                      ),
                      key: const Key('share_qr_poster_status'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: Color(0xFF15803D),
                      ),
                    ),
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _DailySummaryCard extends StatelessWidget {
  const _DailySummaryCard({required this.summary});

  final TodayStoreSummary? summary;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context)!;
    final accepted = summary?.acceptedOrders ?? 0;
    final delivered = summary?.deliveredOrders ?? 0;
    final salesPaise = summary?.grossSalesPaise ?? 0;
    final pendingPay = summary?.pendingPaymentCount ?? 0;

    return Card(
      key: const Key('share_daily_summary_card'),
      margin: EdgeInsets.zero,
      color: const Color(0xFFF8FAFC),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              l10n.shareDailySummaryHeading,
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: _MetricTile(
                    label: l10n.shareSummaryAcceptedLabel,
                    value: '$accepted',
                    accent: const Color(0xFF1D4ED8),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _MetricTile(
                    label: l10n.shareSummaryDeliveredLabel,
                    value: '$delivered',
                    accent: const Color(0xFF15803D),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: _MetricTile(
                    label: l10n.shareSummarySalesLabel,
                    value: formatInrFromPaise(salesPaise),
                    accent: const Color(0xFF0F766E),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: _MetricTile(
                    label: l10n.shareSummaryPendingPayLabel,
                    value: '$pendingPay',
                    accent: pendingPay > 0
                        ? const Color(0xFFC2410C)
                        : const Color(0xFF374151),
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({
    required this.label,
    required this.value,
    required this.accent,
  });

  final String label;
  final String value;
  final Color accent;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: Color(0xFF475569),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w900,
              color: accent,
            ),
          ),
        ],
      ),
    );
  }
}
